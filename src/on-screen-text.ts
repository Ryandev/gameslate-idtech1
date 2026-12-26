/*
 * Ref's On screen page (DOOMREF-06): what the game draws over play, in our own words, numbered on
 * a picture put together from the player's IWAD (tools/on-screen.ts). A note can't be drawn for
 * one game only, so none uses a name that differs between Doom and Freedoom. Where each thing is
 * and when it shows: the engine's `st_stuff.c`, `hu_stuff.c` and `p_user.c`.
 */
import type { ManualCallout } from '@gameslate/sdk';

/** The picture among the built icons: absent from maps built before there was one, where the page
 * has an empty frame. */
export const ON_SCREEN_PICTURE = 'on_screen';

/** The game's screen, in its own pixels: the picture's too. */
export const DOOM_SCREEN = { width: 320, height: 200 } as const;

interface OnScreenThing {
    label: string;
    text: string;
    /** the middle of its number, in the game's pixels: beside the thing, over none of its digits;
     * none for what the picture doesn't show, which is listed below it */
    mark?: readonly [number, number];
}

export const ON_SCREEN: readonly OnScreenThing[] = [
    {
        label: 'Ammo',
        mark: [24, 156],
        text: 'What is left for the weapon in your hands. Blank for one that needs none.',
    },
    { label: 'Health', mark: [72, 156], text: 'At 0% you die. A few pickups take it past 100%.' },
    {
        label: 'Arms',
        mark: [118, 156],
        text: 'Slots 2 to 7: the bright numbers are the weapons you have. Press the number to switch to it.',
    },
    {
        label: 'Your face',
        mark: [158, 156],
        text: 'Bloodier the less health you have. When you are hit it turns to the side the hit came from.',
    },
    {
        label: 'Armour',
        mark: [200, 156],
        text: 'It takes part of each hit, and is used up as it does.',
    },
    {
        label: 'Keys',
        mark: [243, 156],
        text: 'Three places: blue, yellow, red. A key shows here until the level ends.',
    },
    {
        label: 'All your ammo',
        mark: [291, 156],
        text: 'A row for each of the four kinds: how much you have, then the most you can carry.',
    },
    {
        label: 'Your weapon',
        mark: [188, 130],
        text: 'The one in your hands. Shots go up or down by themselves to a target you are facing.',
    },
    {
        label: 'Messages',
        mark: [164, 12],
        text: 'What you just picked up, or which key a door wants. Each stays a few seconds.',
    },
    {
        label: 'Colours over the screen',
        text: 'Red is a hit, stronger the harder it was. Gold is a pickup. Green lasts while harmful floors can’t hurt you, and flickers as that runs out.',
    },
    {
        label: 'What it never shows',
        text: 'How much health an enemy has left. GameSlate’s Map shows that.',
    },
    {
        label: 'Where this picture comes from',
        text: 'It is drawn from your own copy of the game as its maps are built. The numbers in it are an example. On maps built before there was a picture the frame is empty.',
    },
];

/** The page's notes, each with its place on the picture from 0 to 1, or none. */
export const ON_SCREEN_CALLOUTS: ManualCallout[] = ON_SCREEN.map(({ label, text, mark }) =>
    mark
        ? { label, text, at: [mark[0] / DOOM_SCREEN.width, mark[1] / DOOM_SCREEN.height] }
        : { label, text },
);
