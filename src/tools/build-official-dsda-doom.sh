#!/bin/sh
# Proves src/offsets.ts for one of dsda-doom's own Linux downloads (.claude/rules/memory-offsets.md):
# builds its tag as the project's CI does (.github/workflows/continuous_integration.yml, "Linux
# GCC"), with debug info added, checks that the result is the download byte for byte, then prints
# every struct's sizes across the build and the probe's offsets. Nothing it makes is committed.
#
# The program is usr/bin/dsda-doom of the unpacked AppImage: never run the AppImage to unpack it,
# `unsquashfs -o <where its ELF ends>` reads it. In an Ubuntu 22.04 container:
#   podman run --rm -v <folder with the program>:/official:ro -v "$PWD/src/tools":/tools:ro \
#     docker.io/library/ubuntu:22.04 sh /tools/build-official-dsda-doom.sh v0.30.1 /official/dsda-doom \
#     <where the CI checks out>
# The last is work/dsda-doom/dsda-doom in the home folder of GitHub's Ubuntu runner: file names in
# the program (__FILE__) hold it, so under another the sections differ and this says so.
# For v0.30.2 add a fourth argument, any folder: its CI links with a run path to its own SDL, which
# moves the data that follows it by 32 bytes.
#
# 2026-12-29, both with every section the same:
#   v0.30.1 8ed581ad dcd412d2aaff34498f5af3070a5de2a5e0bea520, AppImage sha256
#     b06adf3f0c7d4e82dc1870baf97e67e4dc4e663e37f69070ddc02fa3e97608b0
#   v0.30.2 f981b6d7 7cfc07a44f9ad7a4c9f31425e9877c716078e6a7, AppImage sha256
#     f2574e2086d44bb09ed99e94dcd3ad9cb7b38fca23591cee8d78b526bb205d0f
set -eu
TAG=$1
OFFICIAL=$2
SRC=$3
RUN_PATH=${4:-}
# the two downloads named above; another version is added here with its own, then proved
case $TAG in
    v0.30.1) COMMIT=8ed581ad5c868b4dba1c39eb21d29e4ddbed9fad BUILD_ID=dcd412d2aaff34498f5af3070a5de2a5e0bea520 ;;
    v0.30.2) COMMIT=f981b6d7b04bc6e513fe3aa49a65f006fd7eef68 BUILD_ID=7cfc07a44f9ad7a4c9f31425e9877c716078e6a7 ;;
    *) echo "$TAG: not a version this proves"; exit 1 ;;
esac
TOOLS=$(cd "$(dirname "$0")" && pwd)
export LC_ALL=C DEBIAN_FRONTEND=noninteractive
command -v ninja >/dev/null || { apt-get -qq update && apt-get -y -qq install gcc g++ ca-certificates cmake git ninja-build \
    pkg-config libxmp-dev libfluidsynth-dev fluidsynth libgl-dev libglu1-mesa-dev libmad0-dev \
    libportmidi-dev libsdl2-dev libsdl2-image-dev libsdl2-mixer-dev libvorbis-dev libsndfile1-dev \
    libzip-dev zipcmp zipmerge ziptool >/dev/null; }

found=$(readelf -n "$OFFICIAL" | sed -n 's/.*Build ID: //p')
[ "$found" = "$BUILD_ID" ] || { echo "$OFFICIAL is build ${found:-(none)}, not $TAG's $BUILD_ID"; exit 1; }
[ ! -e "$SRC" ] || { echo "$SRC is already there: use a fresh container"; exit 1; }
mkdir -p "$(dirname "$SRC")"
git -c advice.detachedHead=false clone -q --depth 1 --branch "$TAG" https://github.com/kraflab/dsda-doom.git "$SRC"
at=$(git -C "$SRC" rev-parse HEAD)
[ "$at" = "$COMMIT" ] || { echo "$TAG is now at $at, not $COMMIT"; exit 1; }
echo "commit $at, build $found"
export CC=/usr/bin/gcc CXX=/usr/bin/g++ CFLAGS=-g CXXFLAGS=-g
[ -z "$RUN_PATH" ] || export LDFLAGS="-Wl,-rpath,$RUN_PATH"
cd "$SRC"
cmake -S prboom2 -B build -DCMAKE_BUILD_TYPE=Release -DSTRICT_FIND=ON -G Ninja -DCMAKE_INSTALL_PREFIX=/usr >/dev/null
cmake --build build >/tmp/build.log 2>&1 || { tail -40 /tmp/build.log; exit 1; }
OURS=$SRC/build/dsda-doom

same=1
for section in .text .rodata .data .data.rel.ro .eh_frame; do
    objcopy -O binary --only-section=$section "$OFFICIAL" /tmp/official.bin
    objcopy -O binary --only-section=$section "$OURS" /tmp/ours.bin
    [ -s /tmp/official.bin ] || { echo "$section: not in the download"; same=0; continue; }
    if cmp -s /tmp/official.bin /tmp/ours.bin; then echo "$section: the same"; else echo "$section: DIFFERS"; same=0; fi
done
nm -S "$OFFICIAL" | sort >/tmp/official.nm
nm -S "$OURS" | sort >/tmp/ours.nm
[ -s /tmp/official.nm ] || { echo "symbols: none in the download"; same=0; }
if cmp -s /tmp/official.nm /tmp/ours.nm; then echo "symbols: the same"; else echo "symbols: DIFFER"; same=0; fi
[ $same = 1 ] || { echo "NOT the download's build: its offsets are not proved"; exit 1; }

# one size per struct, or the probe below holds only for the files that see its size
echo "struct sizes (size x compile units):"
objdump --dwarf=info "$OURS" | awk '
    BEGIN { n = split("player_t mobj_t thinker_t mobjinfo_t state_t sector_t line_t side_t wadfile_info_t wad_stats_t map_stats_t mapthing_t", w, " "); for (i = 1; i <= n; i++) want[w[i]] = 1 }
    /^ <[0-9a-f]+><[0-9a-f]+>: Abbrev/ { split($1, p, /[<>]+/); at = p[3]; tag = $NF; name = ""; next }
    /DW_AT_name/ { name = $NF }
    /DW_AT_byte_size/ && tag == "(DW_TAG_structure_type)" { size[at] = $NF }
    /DW_AT_type/ && tag == "(DW_TAG_typedef)" && (name in want) { ref = $NF; gsub(/[<>]|0x/, "", ref); uses[name " " ref]++ }
    END { for (u in uses) { split(u, p, " "); if (p[2] in size) count[p[1] " " size[p[2]]] += uses[u] }
          for (c in count) { split(c, p, " "); print "  " p[1], p[2], "x", count[c]; if (seen[p[1]]++) bad = 1 }
          for (k in want) if (!seen[k]) { print "  " k ": not found"; bad = 1 }
          exit bad }' || { echo "a struct has no size, or more than one"; exit 1; }

# the probe, compiled with the very flags the build gave p_mobj.c
rule=$(sed -n '/p_mobj.c.o:/,/^$/p' build/build.ninja)
flags() { printf '%s\n' "$rule" | sed -n "s/^  $1 = //p"; }
# shellcheck disable=SC2046
gcc $(flags DEFINES) $(flags FLAGS) $(flags INCLUDES) -w -o /tmp/probe "$TOOLS/probe-offsets.c"
/tmp/probe
