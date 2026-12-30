/*
 * The picture of the game's display for Ref's On screen page (DOOMREF-06), put together from the
 * player's IWAD on their PC, never committed (data-licensing.md): a plain room in the game's own
 * textures, the weapon held, a message, and the status bar with each part where the engine puts
 * it (`st_stuff.c`'s ST_*X and ST_*Y, `r_things.c`'s R_DrawPSprite). Facts, not code. The numbers
 * and the message are an example of ours.
 */
import type { AssetOutput } from '@mabelguide/sdk';
import { guardNotNull } from '@mabelguide/sdk';
import { DOOM_SCREEN, ON_SCREEN_PICTURE } from '../on-screen-text.js';
import { DoomGraphics, findPicture, type Rgba } from './textures.js';
import type { Wad } from './wad.js';

const { width: WIDTH, height: HEIGHT } = DOOM_SCREEN;
const BAR_TOP = 168;
/* the game's pixels are taller than wide, 320 x 200 on a 4:3 screen: 5 by 6 is that exactly */
const SCALE = { x: 5, y: 6 } as const;

/** What the picture shows. */
const SHOWN = {
    ammo: 24,
    health: 85,
    armour: 40,
    /** weapon slots held, of 2 to 7 */
    arms: [2, 3],
    /** each kind's amount and most, top to bottom */
    carried: [
        [120, 200],
        [24, 50],
        [0, 50],
        [0, 300],
    ],
    message: 'PICKED UP SOME AMMO.',
} as const;

const WEAPON = 'SHTGA0';
const FACE = 'STFST00';
const BLUE_KEY = 'STKEYS0';
const LETTER = (code: number) => `STCFN${String(code).padStart(3, '0')}`;
const LETTERS = [...new Set(SHOWN.message.replaceAll(' ', ''))].map(c => LETTER(c.charCodeAt(0)));
const DIGITS = [...'0123456789'].flatMap(d => [`STTNUM${d}`, `STYSNUM${d}`, `STGNUM${d}`]);
const PICTURES = ['STBAR', 'STARMS', 'STTPRCNT', WEAPON, FACE, BLUE_KEY, ...LETTERS, ...DIGITS];

/* one that both id's and Freedoom's IWADs have */
const ROOM = {
    wall: ['STARTAN3', 'STARTAN2', 'BROWN1'],
    floor: 'FLOOR4_8',
    ceiling: 'CEIL3_5',
} as const;

type Rgb = readonly [number, number, number];

const texel = (img: Rgba, x: number, y: number): Rgb => {
    const wrap = (v: number, size: number) => ((Math.floor(v) % size) + size) % size;
    const at = (wrap(y, img.height) * img.width + wrap(x, img.width)) * 4;
    return [img.pixels[at] ?? 0, img.pixels[at + 1] ?? 0, img.pixels[at + 2] ?? 0];
};

/* the room, in map units, seen from its middle at the marine's eye height */
const BOX = { halfWidth: 160, ahead: 420, floor: -41, ceiling: 87 } as const;
const FOCAL = WIDTH / 2;
const DARK_AT = 700;

function drawRoom(out: Rgba, room: { wall: Rgba; floor: Rgba; ceiling: Rgba }): void {
    for (let y = 0; y < BAR_TOP; y++)
        for (let x = 0; x < WIDTH; x++) {
            const right = (x + 0.5 - WIDTH / 2) / FOCAL;
            const up = (BAR_TOP / 2 - y - 0.5) / FOCAL;
            const toSide = BOX.halfWidth / Math.abs(right);
            const toFlat = up < 0 ? BOX.floor / up : BOX.ceiling / up;
            const far = Math.min(BOX.ahead, toSide, toFlat);
            const [rx, ry] = [right * far, up * far];
            const rgb =
                far === toFlat
                    ? texel(up < 0 ? room.floor : room.ceiling, rx, far)
                    : texel(room.wall, far === toSide ? far : rx, BOX.ceiling - ry);
            const light = Math.max(0.15, 1 - far / DARK_AT);
            out.pixels.set([...rgb.map(c => c * light), 255], (y * WIDTH + x) * 4);
        }
}

type Pictures = ReadonlyMap<string, NonNullable<ReturnType<typeof findPicture>>>;

class Screen {
    constructor(
        readonly out: Rgba,
        private readonly pictures: Pictures,
    ) {}

    private picture(name: string) {
        const p = this.pictures.get(name);
        guardNotNull(p, () => `${name} isn't among the display's pictures`);
        return p;
    }

    /** Draws a picture as the engine does, its own offsets taken off, down to `bottom`. */
    draw(name: string, x: number, y: number, bottom: number = HEIGHT): void {
        const { img, left, top } = this.picture(name);
        for (let dy = 0; dy < img.height; dy++)
            for (let dx = 0; dx < img.width; dx++) {
                const [px, py] = [x - left + dx, y - top + dy];
                const from = (dy * img.width + dx) * 4;
                if (px < 0 || px >= WIDTH || py < 0 || py >= bottom || img.pixels[from + 3] === 0)
                    continue;
                this.out.pixels.set(img.pixels.subarray(from, from + 4), (py * WIDTH + px) * 4);
            }
    }

    /** A number whose last digit ends at `right`. */
    number(font: string, value: number, right: number, y: number): void {
        const { width } = this.picture(`${font}0`).img;
        [...String(value)]
            .reverse()
            .forEach((d, i) => this.draw(`${font}${d}`, right - width * (i + 1), y));
    }

    text(line: string): void {
        let x = 0;
        for (const c of line) {
            if (c !== ' ') this.draw(LETTER(c.charCodeAt(0)), x, 0);
            x += c === ' ' ? 4 : this.picture(LETTER(c.charCodeAt(0))).img.width;
        }
    }
}

const BAR = {
    numbersTop: 171,
    ammoRight: 44,
    healthRight: 90,
    armourRight: 221,
    arms: { left: 104, digitLeft: 111, digitTop: 172, across: 12, down: 10 },
    face: { left: 143, top: 168 },
    keys: { left: 239, top: 171 },
    carried: { right: 288, mostRight: 314, top: 173, down: 6 },
} as const;

function drawBar(s: Screen): void {
    s.draw('STBAR', 0, BAR_TOP);
    s.number('STTNUM', SHOWN.ammo, BAR.ammoRight, BAR.numbersTop);
    for (const [value, right] of [
        [SHOWN.health, BAR.healthRight],
        [SHOWN.armour, BAR.armourRight],
    ] as const) {
        s.number('STTNUM', value, right, BAR.numbersTop);
        s.draw('STTPRCNT', right, BAR.numbersTop);
    }
    const { arms } = BAR;
    s.draw('STARMS', arms.left, BAR_TOP);
    for (let i = 0; i < 6; i++) {
        const slot = i + 2;
        const font = SHOWN.arms.some(held => held === slot) ? 'STYSNUM' : 'STGNUM';
        s.draw(
            `${font}${slot}`,
            arms.digitLeft + (i % 3) * arms.across,
            arms.digitTop + Math.floor(i / 3) * arms.down,
        );
    }
    s.draw(FACE, BAR.face.left, BAR.face.top);
    s.draw(BLUE_KEY, BAR.keys.left, BAR.keys.top);
    SHOWN.carried.forEach(([amount, most], row) => {
        const y = BAR.carried.top + row * BAR.carried.down;
        s.number('STYSNUM', amount, BAR.carried.right, y);
        s.number('STYSNUM', most, BAR.carried.mostRight, y);
    });
}

/* what the picture needs of one IWAD, or null when it lacks any of it */
function findParts(iwad: Wad) {
    const found = PICTURES.map(name => [name, findPicture([iwad], name)] as const);
    const pictures = new Map(found.flatMap(([name, p]) => (p ? [[name, p] as const] : [])));
    if (pictures.size < new Set(PICTURES).size) return null;
    const graphics = new DoomGraphics([iwad]);
    const [wall] = ROOM.wall.flatMap(name => graphics.texture(name) ?? []);
    const floor = graphics.flat(ROOM.floor);
    const ceiling = graphics.flat(ROOM.ceiling);
    return wall && floor && ceiling ? { pictures, room: { wall, floor, ceiling } } : null;
}

/** The screen, one pixel a pixel of the game's; null when no IWAD has every part of it. */
export function drawDoomScreen(iwads: readonly Wad[]): Rgba | null {
    for (const iwad of iwads) {
        const parts = findParts(iwad);
        if (!parts) continue;
        const out = { width: WIDTH, height: HEIGHT, pixels: new Uint8Array(WIDTH * HEIGHT * 4) };
        drawRoom(out, parts.room);
        const screen = new Screen(out, parts.pictures);
        /* where R_DrawPSprite puts a weapon held still, in a view with the bar under it */
        screen.draw(WEAPON, 1, BAR_TOP / 2 - 100 + 32, BAR_TOP);
        screen.text(SHOWN.message);
        drawBar(screen);
        return out;
    }
    return null;
}

function stretch(img: Rgba): Rgba {
    const width = img.width * SCALE.x;
    const height = img.height * SCALE.y;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const from = (Math.floor(y / SCALE.y) * img.width + Math.floor(x / SCALE.x)) * 4;
            pixels.set(img.pixels.subarray(from, from + 4), (y * width + x) * 4);
        }
    return { width, height, pixels };
}

/** The page's picture, or none when these IWADs can't make it: the page then has an empty frame. */
export function buildOnScreen(iwads: readonly Wad[]): AssetOutput[] {
    const screen = drawDoomScreen(iwads);
    return screen
        ? [{ kind: 'image', id: ON_SCREEN_PICTURE, purpose: 'icon', ...stretch(screen) }]
        : [];
}
