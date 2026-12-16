/*
 * The Doom asset extractor: the player's WADs → for each map a floorplan, its pins (location), a
 * route graph and a 3D mesh, plus one texture atlas per campaign. Runs in the core's sandbox:
 * the core hands in the WADs (read by range) and writes whatever this returns
 * (docs/plugin-architecture.md § Asset extraction). Map ids are scoped by campaign
 * (campaigns.ts), the same way the live source names them. The inventory's pictures come from
 * the IWADs among them (icons.ts).
 */
import type { AssetList, AssetOutput, InputFile, InputPick } from '@gameslate/sdk';
import { Bytes, isCoreInput } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { DOOM_CAMPAIGNS, campaignForWads, campaignMapId } from '../campaigns.js';
import { packAtlas } from './atlas.js';
import { buildIcons, ICON_ASSET, iconNotes } from './icons.js';

type Atlas = ReturnType<typeof packAtlas>;
import { readLevel, unsupportedReason, type Level } from './level.js';
import { levelToLocation } from './map.js';
import { MeshBuilder, WHITE_KEY, surfaceKeys, type MapLooks } from './mesh.js';
import { levelToNavGraph } from './nav.js';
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

/**
 * The campaigns in the player's files: WADs picked one by one are one campaign (an IWAD and its
 * mods, in that order); in a folder, each known campaign whose WADs are all there.
 */
function groupCampaigns(files: readonly InputFile[], pick: InputPick): InputFile[][] {
    if (pick === 'files') {
        const wads = files.filter(f => !isCoreInput(f.name));
        return wads.length ? [wads] : [];
    }
    const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
    return DOOM_CAMPAIGNS.flatMap(c => {
        const set = c.wads.map(w => byName.get(w));
        return set.every((f): f is InputFile => f !== undefined) ? [set] : [];
    });
}

function readCampaign(files: InputFile[]): Campaign {
    const id = campaignForWads(files.map(f => f.name));
    const title = DOOM_CAMPAIGNS.find(c => c.id === id)?.title;
    const wads = files.map(f =>
        readWad({ size: f.size, read: (o, l) => new Bytes(f.read(o, l)) }, f.name),
    );
    const titles = findTitles(wads);
    const maps: CampaignMap[] = [];
    const skipped: string[] = [];
    for (const map of mergeMaps(wads)) {
        const unsupported = unsupportedReason(map);
        if (unsupported) skipped.push(`${id} ${map.name}: ${unsupported} is not supported yet`);
        else maps.push({ id: campaignMapId(id, map.name), map, title: titles.get(map.name) });
    }
    return { id, title, wads, maps, skipped };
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
    });
    return [
        { kind: 'floorplan', id: m.id, drawing },
        { kind: 'location', id: m.id, location },
        { kind: 'nav', id: m.id, graph: levelToNavGraph(looks.level) },
        { kind: 'mesh', id: m.id, data: meshBuilder(c).build(looks), atlas: c.id },
    ];
}

/* every campaign's IWAD, in campaign order: the pictures are the game's, not one campaign's */
const iwadsOf = (campaigns: readonly Campaign[]): Wad[] =>
    campaigns.flatMap(c => c.wads.filter(w => w.kind === 'IWAD'));

/** One extractor instance per run: it keeps each campaign's parsed WADs between assets. */
export function doomAssetExtractor(): AssetExtractor {
    let campaigns: Campaign[] | null = null;
    const campaignsOf = (inputs: readonly InputFile[], pick: InputPick = 'files') => {
        campaigns ??= groupCampaigns(inputs, pick).map(readCampaign);
        return campaigns;
    };
    return {
        listAssets: (inputs, pick): AssetList => {
            const found = campaignsOf(inputs, pick);
            if (found.length === 0)
                return { assets: [], notes: ['no known Doom campaign in these files'] };
            const iwads = iwadsOf(found);
            const icons = iwads.length
                ? [{ id: ICON_ASSET, label: "The inventory's pictures" }]
                : [];
            return {
                assets: [
                    ...icons,
                    ...found.flatMap(c => [
                        { id: `${ATLAS_PREFIX}${c.id}`, label: `${c.title ?? c.id}: textures` },
                        ...c.maps.map(m => ({
                            id: m.id,
                            /* a title already starts with the map's name (`MAP01: Hangar`) */
                            label: `${c.title ?? c.id}: ${m.title ?? m.map.name}`,
                        })),
                    ]),
                ],
                notes: [...iconNotes(iwads), ...found.flatMap(c => c.skipped)],
            };
        },
        buildAsset: (id, inputs): AssetOutput[] => {
            if (id === ICON_ASSET) return buildIcons(iwadsOf(campaignsOf(inputs)));
            for (const c of campaignsOf(inputs)) {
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
            throw new Error(`no asset ${id}`);
        },
    };
}
