import { describe, expect, it } from 'vitest';
import { projectionFor } from './svg.js';

describe('projectionFor', () => {
    it('refuses a map with no vertices rather than frame it on infinities', () => {
        expect(() => projectionFor([])).toThrow('no vertex x values');
    });
});
