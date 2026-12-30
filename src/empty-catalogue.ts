import type { Catalogue } from '@mabelguide/sdk';

/** A catalogue with nothing declared, for the pack to spread its few sections over. */
export const EMPTY_CATALOGUE: Catalogue = {
    items: [],
    counters: [],
    flagSets: [],
    inventoryLayouts: [],
    missions: [],
    collectibles: [],
    reference: [],
    chips: [],
    pinRules: [],
};
