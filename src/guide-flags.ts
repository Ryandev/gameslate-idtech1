/*
 * The flags the level guide's objectives tick from (tools/guide.ts writes the objectives, decode.ts
 * streams the flags). Each names its map: the core judges every objective of the game against
 * the state it has now, so a flag that didn't name its map would tick every map's blue key row
 * while the player held the blue key in one (DOOM-15).
 */

/** True while the player holds this key on this map, and on its tally screen (the level done);
 * false once read and not held. */
export const keyDoneFlag = (mapId: string, keyId: string): string => `${mapId}.key_done.${keyId}`;

/** True once the secret in this sector of this map is found; false while it is still hidden. */
export const secretFoundFlag = (mapId: string, sector: number): string =>
    `${mapId}.secret_found.${sector}`;

/** True on the tally screen (or the episode's ending) after this map, by either of its exits. */
export const levelFinishedFlag = (mapId: string): string => `${mapId}.finished`;

/** True once this one-time switch of this map has been used (DOOM-25). */
export const switchUsedFlag = (mapId: string, line: number): string =>
    `${mapId}.switch_used.${line}`;

/** True once the door in this sector of this map has been opened, false while it hasn't; not sent
 * when there's no telling (DOOM-32). */
export const doorOpenedFlag = (mapId: string, sector: number): string =>
    `${mapId}.door_opened.${sector}`;

export const KEY_COLOURS = ['blue', 'yellow', 'red'] as const;
export type KeyColourName = (typeof KEY_COLOURS)[number];

/** True while a key of this colour that the map placed still lies in the level. */
export const keyLyingFlag = (colour: KeyColourName): string => `${colour}_key_lying`;
