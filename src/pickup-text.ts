/*
 * What each thing the player picks up is for, in our own words, in the names of the game being
 * played (names.ts): its pin's card on the Map, its card in Items and the manual's tables all say
 * it from here (DOOM-38, DOOMREF-05). A weapon's or a key's text names no other thing the
 * Inventory lists: one the player hasn't found is kept back by the spoiler level (SPOILERS-07).
 *
 * The numbers are the engine's (dsda-doom 0.30.1): pellets, ammo a shot and slowing down in
 * `p_pspr.c`, amounts and times in `p_inter.c` and `doomdef.h`.
 */
import { guardNotNull } from '@mabelguide/sdk';
import type { DoomWeaponId } from './decode.js';
import type { KeyColourName } from './guide-flags.js';
import { AMMO_NAMES, PICKUP_NAMES, type GameNames, type Named } from './names.js';
import { KEY_THINGS } from './things.js';

/** Names a thing as one game does. */
export type NameOf = (n: Named) => string;

const A = AMMO_NAMES;

const BERSERK = 2023;

/** A pickup by its THINGS type; names.ts lists every one. */
export function pickupNamed(type: number): Named {
    const named = PICKUP_NAMES.get(type);
    guardNotNull(named, `names.ts names no pickup of type ${type}`);
    return named;
}

/** What each weapon does, by its inventory id. */
export const WEAPON_TEXT: Readonly<Record<DoomWeaponId, (nameOf: NameOf) => string>> = {
    fist: n =>
        `Always with you, and needs no ammo. The ${n(pickupNamed(BERSERK))} makes it hit far harder until the level ends.`,
    chainsaw: () =>
        'Cuts whatever is right in front of you and needs no ammo. It pulls you onto your target while you hold fire.',
    pistol: n =>
        `The gun you start with, one of your ${n(A.bullets)} a shot. Tap to fire: held down, its shots stray.`,
    shotgun: n =>
        `Seven pellets for one of your ${n(A.shells)}. They spread, so it hits hardest close up.`,
    super_shotgun: n =>
        `Fires two of your ${n(A.shells)} at once, twenty pellets in a wide spread. Step close, then mind the slow reload.`,
    chaingun: n =>
        `Fires your ${n(A.bullets)} in a fast stream while you hold the button. Short bursts keep it straight.`,
    rocket_launcher: n =>
        `Fires one of your ${n(A.rockets)} a shot, and the blast hurts all it reaches. That includes you, so keep your distance.`,
    plasma_rifle: n => `A rapid stream of shots that each do solid damage. It runs through your ${n(A.cells)} fast.`,
    bfg9000: n =>
        `One huge shot for 40 ${n(A.cells)}. Besides what it hits, it hurts everything in front of you that you can see.`,
};

const keyText = (colour: KeyColourName): string =>
    `Opens the doors marked ${colour} in this level, as the other kind of ${colour} key does. It stays behind when the level ends.`;

/** What each key does, by its inventory id. */
export const KEY_TEXT = new Map<string, string>(
    [...KEY_THINGS.values()].map(k => [k.id, keyText(k.colour)]),
);

/** What each health, armour and power-up pickup does, by its THINGS type. */
export const PICKUP_EFFECTS: ReadonlyMap<number, string> = new Map([
    [2011, '+10% health, to at most 100%.'],
    [2012, '+25% health, to at most 100%.'],
    [2014, '+1% health, to at most 200%.'],
    [2013, '+100% health, to at most 200%.'],
    [2018, 'Armour up to 100%.'],
    [2019, 'Armour up to 200%.'],
    [2015, '+1% armour, to at most 200%.'],
    [83, 'Health and armour both to 200%.'],
    [BERSERK, 'A far heavier punch until the level ends, and health raised to 100%.'],
    [2025, '1 minute: harmful floors don’t hurt you.'],
    [2024, '1 minute: enemies find you hard to hit.'],
    [2022, '30 seconds: nothing can hurt you.'],
    [2045, '2 minutes: dark places look lit.'],
    [2026, 'This level: the automap shows all of it, rooms not yet visited included.'],
]);

const BACKPACK = 'Doubles how much ammo you can carry, and holds a little of every kind.';

/* the weapons a map places (doomwiki.org/wiki/Thing_types): the Fist and the Pistol never are */
const WEAPON_THINGS: ReadonlyMap<number, DoomWeaponId> = new Map([
    [2005, 'chainsaw'],
    [2001, 'shotgun'],
    [82, 'super_shotgun'],
    [2002, 'chaingun'],
    [2003, 'rocket_launcher'],
    [2004, 'plasma_rifle'],
    [2006, 'bfg9000'],
]);

/** The inventory item each THINGS type gives, by Doom's id for it: those a card can show the pin of. */
export const ITEM_THINGS: ReadonlyMap<number, string> = new Map<number, string>([
    ...[...KEY_THINGS].map(([type, k]): [number, string] => [type, k.id]),
    ...WEAPON_THINGS,
    [8, 'backpack'],
]);

/** The id of the one pin a map gives an item's card to show (`item_shotgun`), on every map alike. */
export const itemPinId = (item: string): string => `item_${item}`;

/** What a pickup's card on the Map says of it; undefined for plain ammo, whose name says it all. */
export function pickupText(type: number, names: GameNames): string | undefined {
    const weapon = WEAPON_THINGS.get(type);
    if (weapon) return WEAPON_TEXT[weapon](n => n[names]);
    const key = KEY_THINGS.get(type);
    if (key) return KEY_TEXT.get(key.id);
    return type === 8 ? BACKPACK : PICKUP_EFFECTS.get(type);
}
