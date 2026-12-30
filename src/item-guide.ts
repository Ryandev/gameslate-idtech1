/*
 * What a tapped weapon or key says in Items (DOOM-38): a line or two on what it does and, while
 * the player lacks it, a button to its pin on the level's map (pins.ts gives one pin of each the
 * same id on every map; where a level has none, the core draws no button).
 */
import type { ReferenceEntry } from '@mabelguide/sdk';
import { guardNotNull } from '@mabelguide/sdk';
import { GAME_NAMES, idIn, type GameNames, type Named } from './names.js';
import { ITEM_THINGS, KEY_TEXT, WEAPON_TEXT, itemPinId, type NameOf } from './pickup-text.js';

const PLACED: ReadonlySet<string> = new Set(ITEM_THINGS.values());

const TEXT: ReadonlyMap<string, (nameOf: NameOf) => string> = new Map([
    ...Object.entries(WEAPON_TEXT),
    ...[...KEY_TEXT].map(([id, text]): [string, () => string] => [id, () => text]),
]);

function entriesIn(id: string, name: Named, game: GameNames): ReferenceEntry[] {
    const item = idIn(id, name, game);
    const text = TEXT.get(id);
    guardNotNull(text, `pickup-text.ts says nothing of ${id}`);
    const entry = { item, title: name[game], summary: text(n => n[game]) };
    /* one no map places has no pin to show, held or not */
    if (!PLACED.has(id)) return [{ id: `about_${item}`, ...entry }];
    return [
        { id: `find_${item}`, ...entry, when: { not: { has: item } }, pinId: itemPinId(id) },
        { id: `about_${item}`, ...entry, when: { has: item } },
    ];
}

/** An item's cards: one while it's held and one while it isn't, for each game that names it apart. */
export const itemGuideOf = ({ id, name }: { id: string; name: Named }): ReferenceEntry[] =>
    GAME_NAMES.filter(n => n === 'doom' || name.freedoom !== name.doom).flatMap(n =>
        entriesIn(id, name, n),
    );
