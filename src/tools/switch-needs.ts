/*
 * The ways through a level that stay shut until a one-time switch is used (DOOM-26): the route
 * needs one of the switches that open it, by the flags the live source streams (DOOM-25). A way
 * that anything else opens or moves too (a face, a line walked over, a switch that works again
 * and again) needs none: nothing the engine keeps says whether those were used.
 */
import type { Condition } from '@gameslate/sdk';
import { SWITCHES_UNREAD_FLAG, switchUsedFlag } from '../guide-flags.js';
import { sectorOpeners } from './door-locks.js';
import type { Level } from './level.js';
import { isOneTimeSwitch, lineTrigger, switchLabel } from './specials.js';

export interface LinkNeed {
    requires: Condition;
    label: string;
}

/** What the way between two sectors, shut at rest, needs: undefined when no one-time switch is the only way. */
export type SwitchNeeds = (from: number, to: number) => LinkNeed | undefined;

export function switchNeeds(level: Level, mapId: string): SwitchNeeds {
    const openers = sectorOpeners(level);
    return (from, to) => {
        const lines = [from, to].flatMap(s => openers.get(s) ?? []);
        const specials = lines.map(i => level.linedefs[i]?.special ?? 0);
        if (lines.length === 0 || !specials.every(isOneTimeSwitch)) return undefined;
        const labels = specials.flatMap(s => {
            const t = lineTrigger(s);
            return t ? [`a ${switchLabel(t)}`] : [];
        });
        return {
            requires: {
                any: [
                    ...[...new Set(lines)].map(i => ({ flag: switchUsedFlag(mapId, i) })),
                    { flag: SWITCHES_UNREAD_FLAG },
                ],
            },
            label: [...new Set(labels)].join(' or '),
        };
    };
}
