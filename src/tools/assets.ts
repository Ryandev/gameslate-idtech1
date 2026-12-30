/*
 * The Doom asset extractor: the player's WADs → for each map a floorplan, its pins (location), a
 * route graph and a 3D mesh, plus one texture atlas per campaign. Runs in the core's sandbox:
 * the core hands in the WADs (read by range) and writes whatever this returns
 * (docs/plugin-architecture.md § Asset extraction). Map ids are scoped by campaign
 * (campaigns.ts), the same way the live source names them. The inventory's pictures come from
 * the IWADs among them (icons.ts).
 */
import type { AssetList, AssetOutput, InputFile, InputPick } from '@mabelguide/sdk';
import { Bytes, isCoreInput } from '@mabelguide/sdk';
import type { AssetExtractor } from '@mabelguide/sdk/plugin';
import { DOOM_CAMPAIGNS, campaignForWads, campaignMapId, wadStem } from '../campaigns.js';
import { packAtlas } from './atlas.js';
import { buildIcons, ICON_ASSET, iconNotes } from './icons.js';
import { buildOnScreen } from './on-screen.js';
import { bestiaryNotes, buildBestiary, type BestiaryCampaign } from './bestiary.js';
import { BESTIARY_ASSET } from '../monsters.js';
import { namesFor, type GameNames } from '../names.js';
import { parseThings } from './level.js';

type Atlas = ReturnType<typeof packAtlas>;
import { readLevel, unsupportedReason, type Level } from './level.js';
import { levelToLocation } from './map.js';
import { MENU_ARCHIVE, readMenuTitles, type MenuTitles } from './menu-titles.js';
import { MeshBuilder, WHITE_KEY, surfaceKeys, type MapLooks } from './mesh.js';
import { levelToNavGraph } from './nav.js';
import { drawnSectors } from './svg.js';
import { parseSectorLooks, parseSideLooks } from './surfaces.js';
import { DoomGraphics, type Rgba } from './textures.js';
import { findTitles } from './titles.js';
import { mergeMaps, readWad, type Wad, type WadMap } from './wad.js';

const ATLAS_PREFIX = 'atlas.';
const WHITE: Rgba = { width: 2, height: 2, pixels: new Uint8Array(16).fill(255) };

interface CampaignMap {
    id: string;
    map: WadMap;
    title: string | undefined;
}

/** What one campaign's WADs hold; built once per run and reused for every asset. */
interface Campaign {
    id: string;
    title: string | undefined;
    /** the IWAD's file name: whose names its monsters and items go by (names.ts) */
    iwadName: string;
    wads: Wad[];
    maps: CampaignMap[];
    skipped: string[];
    built?: { graphics: DoomGraphics; looks: Map<string, MapLooks>; atlas: Atlas };
}

/** Episode maps keep their episode under the campaign title (`The Ultimate Doom · Episode 2`). */
function actFor(campaignTitle: string | undefined, mapName: string): string | undefined {
    const episode = /^E(\d)M\d+$/.exec(mapName)?.[1];
    if (!campaignTitle) return undefined;
    return episode ? `${campaignTitle} · Episode ${episode}` : campaignTitle;
}

const WAD_MAGICS = new Set(['IWAD', 'PWAD']);
const MAGIC_BYTES = 4;
/* a note holds 500 characters (AssetListSchema) */
const MAX_REASON_CHARS = 200;

/* by its header: the KEX re-release keeps .kpf zips, DLLs and logs beside its WADs */
const isWad = (f: InputFile): boolean =>
    f.size >= MAGIC_BYTES &&
    WAD_MAGICS.has(new Bytes(f.read(0, MAGIC_BYTES)).subarray(0, MAGIC_BYTES).toString('latin1'));

/** The player's own files picked one by one, the core's inputs left out. */
const pickedFiles = (files: readonly InputFile[]) => files.filter(f => !isCoreInput(f.name));

/**
 * The campaigns in the player's files: WADs picked one by one are one campaign (an IWAD and its
 * mods, in that order); in a folder, each known campaign whose WADs are all there. Only WADs:
 * nothing else is ever read as one.
 */
function groupCampaigns(files: readonly InputFile[], pick: InputPick): InputFile[][] {
    if (pick === 'files') {
        const wads = pickedFiles(files).filter(isWad);
        return wads.length ? [wads] : [];
    }
    const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
    return DOOM_CAMPAIGNS.flatMap(c => {
        const set = c.wads.map(w => byName.get(w));
        return set.every((f): f is InputFile => f !== undefined) ? [set] : [];
    });
}

/* a picked file that isn't a WAD is said, not read */
const notWadNotes = (files: readonly InputFile[], pick: InputPick): string[] =>
    pick === 'files'
        ? pickedFiles(files)
              .filter(f => !isWad(f))
              .map(f => `${f.name} is not a WAD: left out`)
        : [];

/**
 * The level names in the re-release's menu, beside the WADs of its folder. Expected to be absent
 * (a folder of WADs alone, files picked one by one); one that can't be read costs only the names,
 * so it's said rather than stopping the maps.
 */
function menuTitlesIn(
    files: readonly InputFile[],
    pick: InputPick,
): { titles: MenuTitles; notes: string[] } {
    const archive =
        pick === 'folder' ? files.find(f => f.name.toLowerCase() === MENU_ARCHIVE) : undefined;
    if (!archive) return { titles: new Map(), notes: [] };
    try {
        return { titles: readMenuTitles(archive), notes: [] };
    } catch (e) {
        /* recovers without names: the levels keep their numbers, and the note says why */
        const why = e instanceof Error ? e.message : String(e);
        return {
            titles: new Map(),
            notes: [
                `${archive.name}: no level names read, so Doom's and Doom II's levels go by number (${why.slice(0, MAX_REASON_CHARS)})`,
            ],
        };
    }
}

function readCampaign(files: InputFile[], menu: MenuTitles): Campaign {
    const id = campaignForWads(files.map(f => f.name));
    const title = DOOM_CAMPAIGNS.find(c => c.id === id)?.title;
    const wads = files.map(f =>
        readWad({ size: f.size, read: (o, l) => new Bytes(f.read(o, l)) }, f.name),
    );
    const titles = findTitles(
        wads.map((wad, i) => ({ wad, named: menu.get(wadStem(files[i]?.name ?? '')) })),
    );
    const maps: CampaignMap[] = [];
    const skipped: string[] = [];
    for (const map of mergeMaps(wads)) {
        const unsupported = unsupportedReason(map);
        if (unsupported) skipped.push(`${id} ${map.name}: ${unsupported} is not supported yet`);
        else maps.push({ id: campaignMapId(id, map.name), map, title: titles.get(map.name) });
    }
    const iwadAt = wads.findIndex(w => w.kind === 'IWAD');
    const iwadName = files[iwadAt >= 0 ? iwadAt : 0]?.name ?? id;
    return { id, title, iwadName, wads, maps, skipped };
}

function imageFor(key: string, graphics: DoomGraphics): Rgba | null {
    if (key === WHITE_KEY) return WHITE;
    const name = key.slice(2);
    return key.startsWith('F:') ? graphics.flat(name) : graphics.texture(name);
}

/* The campaign's levels, surfaces and atlas (only the textures its maps use), parsed once. */
function buildCampaign(c: Campaign): NonNullable<Campaign['built']> {
    if (c.built) return c.built;
    const graphics = new DoomGraphics(c.wads);
    const looks = new Map<string, MapLooks>();
    const images = new Map<string, Rgba>();
    for (const m of c.maps) {
        const level: Level = readLevel(m.map);
        const l = { level, sides: parseSideLooks(m.map), sectors: parseSectorLooks(m.map) };
        looks.set(m.id, l);
        for (const key of surfaceKeys(l)) {
            const img = images.has(key) ? undefined : imageFor(key, graphics);
            if (img) images.set(key, img);
        }
    }
    c.built = { graphics, looks, atlas: packAtlas(images) };
    return c.built;
}

function meshBuilder(c: Campaign): MeshBuilder {
    const { atlas, graphics } = buildCampaign(c);
    const builder = new MeshBuilder(atlas.rects);
    for (const key of atlas.rects.keys()) {
        if (!key.startsWith('T:')) continue;
        const img = graphics.texture(key.slice(2));
        if (img) builder.setTextureSize(key.slice(2), img.width, img.height);
    }
    return builder;
}

function buildMap(c: Campaign, m: CampaignMap): AssetOutput[] {
    const looks = buildCampaign(c).looks.get(m.id);
    if (!looks) throw new Error(`${m.id}: not read`);
    const { drawing, location } = levelToLocation(looks.level, {
        id: m.id,
        title: m.title,
        act: actFor(c.title, m.map.name),
        /* each campaign's pins and guide by its own IWAD's names (DOOM-18) */
        names: namesFor(c.iwadName),
    });
    return [
        { kind: 'floorplan', id: m.id, drawing },
        { kind: 'location', id: m.id, location },
        { kind: 'nav', id: m.id, graph: levelToNavGraph(looks.level) },
        /* a level whose every line the automap hides has nothing to show in 3D (DOOM-35) */
        ...(drawnSectors(looks.level).size
            ? [{ kind: 'mesh' as const, id: m.id, data: meshBuilder(c).build(looks), atlas: c.id }]
            : []),
    ];
}

/* Ref and the asset list name things one way, by the first campaign's IWAD */
const namesOf = (campaigns: readonly Campaign[]): GameNames =>
    namesFor(campaigns[0]?.iwadName ?? null);

/* the campaigns named as the first is: Ref's monsters and the pictures are one set for them all, so
 * in a folder holding id's WADs and Freedoom's they are id's, never a mix (DOOM-40) */
const sharingNames = (campaigns: readonly Campaign[]): Campaign[] =>
    campaigns.filter(c => namesFor(c.iwadName) === namesOf(campaigns));

/* every such campaign's IWAD, in campaign order: the pictures are the game's, not one campaign's */
const iwadsOf = (campaigns: readonly Campaign[]): Wad[] =>
    sharingNames(campaigns).flatMap(c => c.wads.filter(w => w.kind === 'IWAD'));

const bestiaryCampaigns = (campaigns: readonly Campaign[]): BestiaryCampaign[] =>
    sharingNames(campaigns).map(c => ({
        title: c.title ?? c.id,
        wads: c.wads,
        maps: c.maps.map(m => ({ name: m.map.name, things: parseThings(m.map) })),
    }));

/*
 * Ref's monsters span every campaign of a pick, so their asset names the pick: a fresh builder,
 * which isn't told it, then builds them from the grouping the list showed (a mod picked with
 * Doom II's IWAD, not Doom II alone from the folder grouping). Its notes file is the one name.
 */
const bestiaryAssetId = (pick: InputPick) => `${BESTIARY_ASSET}.${pick}`;

/* One asset's outputs from these campaigns as this pick groups them, or null when none has it. */
function buildFrom(
    campaigns: readonly Campaign[],
    id: string,
    pick: InputPick,
): AssetOutput[] | null {
    if (id === bestiaryAssetId(pick)) {
        return campaigns.length
            ? buildBestiary(bestiaryCampaigns(campaigns), namesOf(campaigns))
            : null;
    }
    if (id === ICON_ASSET) {
        const iwads = iwadsOf(campaigns);
        return iwads.length ? [...buildIcons(iwads), ...buildOnScreen(iwads)] : null;
    }
    for (const c of campaigns) {
        if (id === `${ATLAS_PREFIX}${c.id}`) {
            const { image } = buildCampaign(c).atlas;
            return [
                {
                    kind: 'image',
                    id: c.id,
                    width: image.width,
                    height: image.height,
                    pixels: image.pixels,
                },
            ];
        }
        const m = c.maps.find(x => x.id === id);
        if (m) return buildMap(c, m);
    }
    return null;
}

/*
 * The core builds in fresh sandboxes (one per builder thread) that never ran listAssets, and
 * buildAsset isn't told the pick: such a build looks in a folder's known campaigns first, then
 * in the WADs as picked one by one.
 */
const BUILD_PICKS: readonly InputPick[] = ['folder', 'files'];

/** One extractor instance per sandbox: it keeps each campaign's parsed WADs between assets. */
export function doomAssetExtractor(): AssetExtractor {
    const grouped = new Map<InputPick, { campaigns: Campaign[]; menuNotes: string[] }>();
    let listedPick: InputPick | undefined;
    const campaignsOf = (inputs: readonly InputFile[], pick: InputPick) => {
        const known = grouped.get(pick);
        if (known) return known;
        const menu = menuTitlesIn(inputs, pick);
        const found = {
            campaigns: groupCampaigns(inputs, pick).map(files => readCampaign(files, menu.titles)),
            menuNotes: menu.notes,
        };
        grouped.set(pick, found);
        return found;
    };
    return {
        listAssets: (inputs, pick): AssetList => {
            listedPick = pick;
            const { campaigns: found, menuNotes } = campaignsOf(inputs, pick);
            const skipped = notWadNotes(inputs, pick);
            if (found.length === 0)
                return { assets: [], notes: ['no known Doom campaign in these files', ...skipped] };
            const iwads = iwadsOf(found);
            const icons = iwads.length
                ? [{ id: ICON_ASSET, label: "The inventory's and Ref's pictures" }]
                : [];
            return {
                assets: [
                    ...icons,
                    { id: bestiaryAssetId(pick), label: "Ref's monsters" },
                    ...found.flatMap(c => [
                        { id: `${ATLAS_PREFIX}${c.id}`, label: `${c.title ?? c.id}: textures` },
                        ...c.maps.map(m => ({
                            id: m.id,
                            /* a title already starts with the map's name (`MAP01: Hangar`) */
                            label: `${c.title ?? c.id}: ${m.title ?? m.map.name}`,
                            /* the core builds the level the player is in first (DOOM-23) */
                            locations: [m.id],
                        })),
                    ]),
                ],
                notes: [
                    ...skipped,
                    ...menuNotes,
                    ...iconNotes(iwads, namesOf(found)),
                    ...found.flatMap(c => c.skipped),
                    ...bestiaryNotes(bestiaryCampaigns(found), namesOf(found)),
                ],
            };
        },
        buildAsset: (id, inputs): AssetOutput[] => {
            for (const pick of listedPick ? [listedPick] : BUILD_PICKS) {
                const out = buildFrom(campaignsOf(inputs, pick).campaigns, id, pick);
                if (out) return out;
            }
            throw new Error(`no asset ${id}`);
        },
    };
}
