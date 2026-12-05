#!/bin/sh
# Builds dsda-doom v0.30.1 (commit 8ed581ad, the one games/doom/offsets.ts was verified against)
# with its symbol table, inside an Arch container. Output: /out/dsda-doom + dsda-doom.wad.
#
# On the PC (rootless podman; ChimeraOS is Arch-based, so the binary runs on the host):
#   mkdir -p ~/Games/Doom/build ~/Games/Doom/out && cp build-dsda-doom.sh ~/Games/Doom/build/build.sh
#   podman run --rm -v ~/Games/Doom/build:/build:Z -v ~/Games/Doom/out:/out:Z \
#     docker.io/library/archlinux:latest sh /build/build.sh
# Then bundle the libraries the host lacks (libSDL2_mixer-2.0.so.0, libxmp.so.4) into
# ~/Games/Doom/lib, set the binary's runpath to $ORIGIN/lib (patchelf), and pin its build id in
# games/doom/source.ts. The 2026-11-28 build: 4c82b6ce72a4173179c49c6b13538376fe92e3e4.
set -e
pacman -Syu --noconfirm --needed base-devel cmake git sdl2 sdl2_mixer libzip zlib glu libmad libvorbis libsndfile openal libxmp patchelf >/dev/null
cd /tmp && rm -rf dsda-doom && git clone -q https://github.com/kraflab/dsda-doom.git && cd dsda-doom
git checkout -q 8ed581ad5c868b4dba1c39eb21d29e4ddbed9fad
cmake -S prboom2 -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DWITH_FLUIDSYNTH=OFF -DWITH_PORTMIDI=OFF -DWITH_DUMB=OFF -DWITH_IMAGE=OFF >/tmp/cmake.log 2>&1 || { tail -30 /tmp/cmake.log; exit 1; }
cmake --build build -j"$(nproc)" >/tmp/build.log 2>&1 || { tail -40 /tmp/build.log; exit 1; }
cp build/dsda-doom /out/ && cp build/dsda-doom.wad /out/ 2>/dev/null || find build -name "dsda-doom.wad" -exec cp {} /out/ \;
echo BUILD_OK
