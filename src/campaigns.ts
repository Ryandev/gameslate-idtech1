/*
 * Which set of WADs is being played. Doom II, TNT, Plutonia, No Rest for the Living and the Master
 * Levels all number their maps MAP01–MAP32, so map ids are scoped by campaign (`plutonia.map01`).
 * The campaign is the first PWAD, else the IWAD, by file name: the live source reads it from the
 * game's own list of loaded WADs (loaded-wads.ts; the demo page's engine, from its command line) and
 * the extractor from its --wad list, so the two always agree.
 */

/** Campaigns the extractor looks for in a WAD folder (the Steam re-release's, or the player's own
 * beside dsda-doom), by file name; the manifest's inputs name the same files (manifest.test.ts). */
export const DOOM_CAMPAIGNS: ReadonlyArray<{ id: string; title: string; wads: readonly string[] }> =
    [
        { id: 'doom', title: 'The Ultimate Doom', wads: ['doom.wad'] },
        { id: 'doom2', title: 'Doom II', wads: ['doom2.wad'] },
        { id: 'tnt', title: 'Final Doom: TNT Evilution', wads: ['tnt.wad'] },
        { id: 'plutonia', title: 'Final Doom: The Plutonia Experiment', wads: ['plutonia.wad'] },
        { id: 'nerve', title: 'No Rest for the Living', wads: ['doom2.wad', 'nerve.wad'] },
        { id: 'masterlevels', title: 'Master Levels', wads: ['doom2.wad', 'masterlevels.wad'] },
        { id: 'sigil', title: 'SIGIL', wads: ['doom.wad', 'sigil.wad'] },
        { id: 'sigil2', title: 'SIGIL II', wads: ['doom.wad', 'sigil2.wad'] },
        { id: 'id1', title: 'Legacy of Rust', wads: ['doom2.wad', 'id1.wad'] },
        { id: 'freedoom1', title: 'Freedoom: Phase 1', wads: ['freedoom1.wad'] },
        { id: 'freedoom2', title: 'Freedoom: Phase 2', wads: ['freedoom2.wad'] },
    ];

/** A WAD's file name without its folder or extension, lower case: `doom2`. */
export const wadStem = (path: string) =>
    (path.split(/[\\/]/).pop() ?? path).replace(/\.wad$/i, '').toLowerCase();

/** The campaign for an ordered WAD list (IWAD first, then PWADs). */
export function campaignForWads(wads: readonly string[]): string {
    const named = wads[1] ?? wads[0];
    if (named === undefined) throw new Error('a campaign needs at least one WAD');
    return wadStem(named);
}

/** The IWAD and PWADs named on a Doom source port's command line (`-iwad x -file a b`). */
export function wadsFromCommandLine(args: readonly string[]): string[] {
    const iwadAt = args.indexOf('-iwad');
    const iwad = iwadAt >= 0 ? args[iwadAt + 1] : undefined;
    if (iwad === undefined) return [];
    const pwads: string[] = [];
    const fileAt = args.indexOf('-file');
    if (fileAt >= 0) {
        for (const arg of args.slice(fileAt + 1)) {
            if (arg.startsWith('-')) break;
            pwads.push(arg);
        }
    }
    return [iwad, ...pwads];
}

/** The map's own name from a location id: `plutonia.map01` → `MAP01`. */
export const mapNameOf = (locationId: string): string =>
    (locationId.split('.').pop() ?? locationId).toUpperCase();

/*
 * The location on the title screen between its attract demos' reels, where no map plays (a demo
 * playing a level is in that level, DOOM-12). A map id always has a campaign and a dot, so this
 * can't name a map.
 */
export const TITLE_LOCATION_ID = 'title';

/*
 * A flag: true while a demo plays a level (the title's attract loop, or one started with
 * -playdemo), whose map and marine the state then carries and nothing else (DOOM-12); false in
 * the player's own play. Never a progress flag.
 */
export const ATTRACT_DEMO_FLAG = 'attract_demo';

const CAMPAIGN_FLAG = 'campaign.';

/** True in every state that carries the player's best on each level: the campaign they are of, so the
 * list can name its levels on the title too, where no map says it (records.ts, DOOM-31). */
export const campaignFlag = (campaign: string): string => `${CAMPAIGN_FLAG}${campaign}`;

/** The campaign a state's flags name (`doom2`), or undefined with none. */
export const findCampaign = (flags: Readonly<Record<string, boolean>>): string | undefined =>
    Object.keys(flags)
        .find(f => f.startsWith(CAMPAIGN_FLAG) && flags[f])
        ?.slice(CAMPAIGN_FLAG.length);

/** A map's id within its campaign: `doom.e1m1`, `plutonia.map01`. */
export const campaignMapId = (campaign: string, mapName: string): string =>
    `${campaign}.${mapName.toLowerCase()}`;
