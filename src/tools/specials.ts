/* What linedef and sector specials mean for the floorplan (doomwiki.org/wiki/Linedef_type). */

export type KeyColour = 'blue' | 'yellow' | 'red' | 'any';

export type LineRole =
    | { role: 'door' }
    | { role: 'keyDoor'; key: KeyColour }
    | { role: 'exit'; secret: boolean }
    | { role: 'none' };

const DOORS = new Set([1, 26, 27, 28, 31, 32, 33, 34, 117, 118]);
const KEY_DOORS = new Map<number, KeyColour>([
    [26, 'blue'],
    [32, 'blue'],
    [99, 'blue'],
    [133, 'blue'],
    [27, 'yellow'],
    [34, 'yellow'],
    [136, 'yellow'],
    [137, 'yellow'],
    [28, 'red'],
    [33, 'red'],
    [134, 'red'],
    [135, 'red'],
]);
const EXITS = new Map<number, boolean>([
    [11, false],
    [52, false],
    [197, false],
    [51, true],
    [124, true],
    [198, true],
]);

/* Boom generalized linedef ranges and the locked-door key field (bits 6-8). */
const GEN_LOCKED_MIN = 0x3800;
const GEN_DOOR_MIN = 0x3c00;
const GEN_DOOR_MAX = 0x3fff;
const GEN_KEY_SHIFT = 6;
const GEN_KEY_MASK = 0x7;
const GEN_KEYS: KeyColour[] = ['any', 'red', 'blue', 'yellow', 'red', 'blue', 'yellow', 'any'];

/** Linedef flag: drawn as a one-sided wall on the automap, so it hides a secret door. */
export const ML_SECRET = 0x20;
/** Linedef flag: never drawn on the automap (closets, teleport destinations, hidden areas). */
export const ML_DONTDRAW = 0x80;

export function lineRole(special: number): LineRole {
    const key = KEY_DOORS.get(special);
    if (key) return { role: 'keyDoor', key };
    if (DOORS.has(special)) return { role: 'door' };
    const secret = EXITS.get(special);
    if (secret !== undefined) return { role: 'exit', secret };
    if (special >= GEN_DOOR_MIN && special <= GEN_DOOR_MAX) return { role: 'door' };
    if (special >= GEN_LOCKED_MIN && special < GEN_DOOR_MIN) {
        return {
            role: 'keyDoor',
            key: GEN_KEYS[(special >> GEN_KEY_SHIFT) & GEN_KEY_MASK] ?? 'any',
        };
    }
    return { role: 'none' };
}

const SECRET_SPECIAL = 9;
const LIGHT_SPECIAL_MASK = 0x1f;
const BOOM_SECRET_BIT = 0x80;

/** Vanilla special 9, or Boom's generalized secret bit (Boom also keeps 9 in the low bits). */
export function isSecretSector(special: number): boolean {
    return (special & LIGHT_SPECIAL_MASK) === SECRET_SPECIAL || (special & BOOM_SECRET_BIT) !== 0;
}

/** How the player sets a line off: walk over it, press Use on a switch, shoot it, or open it (a door). */
export type Activation = 'walk' | 'switch' | 'shoot' | 'door';
/** What it does to the sectors it targets. */
export type TriggerAction = 'door' | 'lift' | 'floor' | 'stairs' | 'teleport' | 'ceiling' | 'exit';

export interface LineTrigger {
    activation: Activation;
    action: TriggerAction;
}

/* Vanilla line types by activation and action (doomwiki.org/wiki/Linedef_type). */
const VANILLA_TRIGGERS: ReadonlyArray<[Activation, TriggerAction, readonly number[]]> = [
    ['door', 'door', [1, 26, 27, 28, 31, 32, 33, 34, 117, 118]],
    ['walk', 'door', [2, 3, 4, 16, 75, 76, 86, 90, 105, 106, 107, 108, 109, 110]],
    [
        'switch',
        'door',
        [29, 42, 50, 61, 63, 99, 103, 111, 112, 113, 114, 115, 116, 133, 134, 135, 136, 137],
    ],
    ['shoot', 'door', [46]],
    /* 53 and 87 start a perpetual lift */
    ['walk', 'lift', [10, 53, 87, 88, 120, 121]],
    ['switch', 'lift', [21, 62, 122, 123]],
    [
        'walk',
        'floor',
        [
            5, 19, 22, 30, 36, 37, 38, 56, 58, 59, 82, 83, 84, 91, 92, 93, 94, 95, 96, 98, 119, 128,
            129, 130,
        ],
    ],
    /* 9 is the donut: its pillar lowers and the ring around it rises */
    [
        'switch',
        'floor',
        [
            9, 14, 15, 18, 20, 23, 45, 55, 60, 64, 65, 66, 67, 68, 69, 70, 71, 101, 102, 131,
            132, 140,
        ],
    ],
    ['shoot', 'floor', [24, 47]],
    ['walk', 'stairs', [8, 100]],
    ['switch', 'stairs', [7, 127]],
    ['walk', 'teleport', [39, 97, 125, 126]],
    ['walk', 'ceiling', [6, 25, 40, 44, 72, 73, 77, 141]],
    ['switch', 'ceiling', [41, 43, 49]],
    ['walk', 'exit', [52, 124]],
    ['switch', 'exit', [11, 51]],
];

const VANILLA_TRIGGER_MAP = new Map<number, LineTrigger>(
    VANILLA_TRIGGERS.flatMap(([activation, action, types]) =>
        types.map((t): [number, LineTrigger] => [t, { activation, action }]),
    ),
);

/* Boom generalized types: the low 3 bits are the trigger (W1 WR S1 SR G1 GR D1 DR). */
const GEN_ACTIONS: ReadonlyArray<[number, number, TriggerAction]> = [
    [0x2f80, 0x3000, 'ceiling'],
    [0x3000, 0x3400, 'stairs'],
    [0x3400, 0x3800, 'lift'],
    [0x3800, 0x4000, 'door'],
    [0x4000, 0x6000, 'ceiling'],
    [0x6000, 0x8000, 'floor'],
];
const GEN_ACTIVATIONS: Activation[] = [
    'walk',
    'walk',
    'switch',
    'switch',
    'shoot',
    'shoot',
    'door',
    'door',
];

/* the vanilla switches and shot walls that work once (doomwiki.org/wiki/Linedef_type: S1, G1) */
const ONE_TIME_SWITCHES = new Set([
    7, 9, 14, 15, 18, 20, 21, 23, 24, 29, 41, 47, 49, 50, 55, 71, 101, 102, 103, 111, 112, 113, 122,
    127, 131, 133, 135, 137, 140,
]);
const GEN_MIN = 0x2f80;
const GEN_MAX = 0x7fff;
/* of the trigger field: S1 and G1 */
const GEN_ONE_TIME = new Set([2, 4]);

/** A switch, or a wall that is shot, that works once: the engine clears its special as it's used. */
export const isOneTimeSwitch = (special: number): boolean =>
    ONE_TIME_SWITCHES.has(special) ||
    (special >= GEN_MIN && special <= GEN_MAX && GEN_ONE_TIME.has(special & 0x7));

/* Teleporters that take the player (doomwiki.org/wiki/Linedef_type): vanilla's and Boom's to a
 * landing thing in the tagged sector, and Boom's to the line with the same tag. The ones for
 * monsters alone (125, 126, 264 to 269) are left out. */
const PLAYER_TELEPORTS_TO_THING = new Set([39, 97, 174, 195, 207, 208, 209, 210]);
const PLAYER_TELEPORTS_TO_LINE = new Set([243, 244, 262, 263]);

/** Where a line teleports the player to: a landing thing, another line, or nowhere. */
export function playerTeleport(special: number): 'thing' | 'line' | 'none' {
    if (PLAYER_TELEPORTS_TO_THING.has(special)) return 'thing';
    return PLAYER_TELEPORTS_TO_LINE.has(special) ? 'line' : 'none';
}

/** How a line is triggered and what it does, or null when it isn't a trigger the guide describes. */
export function lineTrigger(special: number): LineTrigger | null {
    const vanilla = VANILLA_TRIGGER_MAP.get(special);
    if (vanilla) return vanilla;
    const gen = GEN_ACTIONS.find(([lo, hi]) => special >= lo && special < hi);
    const activation = GEN_ACTIVATIONS[special & 0x7];
    return gen && activation ? { activation, action: gen[2] } : null;
}

/* the vanilla door lines that only close a door, or close it for a while */
const DOOR_CLOSERS = new Set([3, 16, 42, 50, 75, 76, 107, 110, 113, 116]);
/* the vanilla one-time door lines that are no switch: walked over (W1), or the door's own face (D1) */
const ONE_TIME_DOORS = new Set([2, 4, 31, 32, 33, 34, 108, 109, 118]);
/* Boom's doors: the kind field (open for a while, open, close for a while, close; a locked one only
 * opens), and of the trigger field, W1 and D1 */
const GEN_DOOR_KIND_MASK = 0x60;
const GEN_DOOR_CLOSES = 0x40;
const GEN_ONE_TIME_DOOR = new Set([0, 6]);

/**
 * What a player's use of a door line (one whose trigger's action is `door`) says of its door:
 * `once`, spent only by opening it; `sure`, a use opens it, or is a walk through it, opened by a
 * monster (the engine counts both alike); `tried`, a use may do nothing (a lock, a press on a line
 * that is to be walked over, a switch pressed from behind) or, for a shot, isn't counted; `none`, it
 * never opens it.
 */
export type DoorOpener = 'once' | 'sure' | 'tried' | 'none';

export function doorOpener(special: number, twoSided: boolean): DoorOpener {
    const generalized = special >= GEN_MIN;
    const closes = generalized
        ? special >= GEN_DOOR_MIN && (special & GEN_DOOR_KIND_MASK) >= GEN_DOOR_CLOSES
        : DOOR_CLOSERS.has(special);
    if (closes) return 'none';
    const once = generalized
        ? GEN_ONE_TIME_DOOR.has(special & 0x7)
        : ONE_TIME_DOORS.has(special);
    if (once || isOneTimeSwitch(special)) return 'once';
    if (lineRole(special).role === 'keyDoor') return 'tried';
    const activation = lineTrigger(special)?.activation;
    return activation === 'door' || (activation === 'switch' && !twoSided) ? 'sure' : 'tried';
}

/** The player's height, the room they need to stand (doomwiki.org/wiki/Player): a door is open once
 * they fit under it. */
export const PLAYER_HEIGHT = 56;
