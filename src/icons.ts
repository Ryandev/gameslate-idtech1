/*
 * The inventory's pictures, by the icon ids the catalogue names: each one the pickup's sprite in
 * the player's IWAD (ids commit, the pictures are built on the player's PC: data-licensing.md).
 * An icon id is the id of the item or counter it pictures. The Fist has no pickup, so no sprite.
 */
export const DOOM_ICON_SPRITES = {
    chainsaw: 'CSAWA0',
    /* never placed in a map; only Freedoom's IWADs draw it (OPTIONAL_ICONS) */
    pistol: 'PISTA0',
    shotgun: 'SHOTA0',
    super_shotgun: 'SGN2A0',
    chaingun: 'MGUNA0',
    rocket_launcher: 'LAUNA0',
    plasma_rifle: 'PLASA0',
    bfg9000: 'BFUGA0',
    blue_keycard: 'BKEYA0',
    yellow_keycard: 'YKEYA0',
    red_keycard: 'RKEYA0',
    blue_skull: 'BSKUA0',
    yellow_skull: 'YSKUA0',
    red_skull: 'RSKUA0',
    backpack: 'BPAKA0',
    /* the Ammo cards: a clip, four shells, a rocket, a cell */
    bullets: 'CLIPA0',
    shells: 'SHELA0',
    rockets: 'ROCKA0',
    cells: 'CELLA0',
} as const satisfies Record<string, string>;

export type DoomIconId = keyof typeof DOOM_ICON_SPRITES;

/*
 * Pictures some IWADs lack, each with the note the asset list gives then: the slot keeps its name
 * (DOOM-09). Only Doom II's IWADs (and Final Doom's, Freedoom 2's) have the Super Shotgun. No id
 * IWAD has PISTA0: the engine names no pistol pickup sprite (info.c's sprnames), so only
 * Freedoom's draw one.
 */
export const OPTIONAL_ICONS: ReadonlyMap<DoomIconId, string> = new Map<DoomIconId, string>([
    ['pistol', "id's IWADs have no picture of the pistol: its slot shows its name"],
    ['super_shotgun', "the super shotgun's picture needs Doom II's IWAD: its slot shows its name"],
]);
