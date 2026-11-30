import { describe, expect, it } from 'vitest';
import { computeScore, measureDifficulty, mulberry32, playout } from '../assets/core/Difficulty';
import { loadLevel } from './helpers';

describe('computeScore', () => {
    it('matches the formula on stubbed metrics', () => {
        // Easiest possible: no jams, no early deaths, min cars/colours, no pressure.
        expect(computeScore({ fSmart: 0, rEarly: 0, cars: 6, colours: 3, pressure: 0 })).toBe(1);
        // Everything maxed out.
        expect(computeScore({ fSmart: 1, rEarly: 1, cars: 70, colours: 8, pressure: 1 })).toBe(10);
        // Mid example: fSmart .5, rEarly .2, 38 cars (carsNorm .5), 5 colours (colNorm .4), pressure .5.
        const s = computeScore({ fSmart: 0.5, rEarly: 0.2, cars: 38, colours: 5, pressure: 0.5 });
        const expected = Math.round(Math.min(10, 1 + 9 * (0.4 * 0.5 + 0.15 * 0.2 + 0.2 * 0.5 + 0.1 * 0.4 + 0.15 * 0.5)) * 10) / 10;
        expect(s).toBe(expected);
        // Clamps below 1 and above 10.
        expect(computeScore({ fSmart: 0, rEarly: 0, cars: 0, colours: 0, pressure: 0 })).toBe(1);
    });
});

describe('playout determinism', () => {
    it('same seed -> identical outcome on a real level', () => {
        const level = loadLevel(1);
        const a = playout(level, mulberry32(1001), true);
        const b = playout(level, mulberry32(1001), true);
        expect(a.status).toBe(b.status);
        expect(a.parkedLeft).toBe(b.parkedLeft);
        // A different seed may differ but must still terminate cleanly.
        const c = playout(level, mulberry32(42), false);
        expect(['won', 'jammed']).toContain(c.status);
    });
});

describe('measureDifficulty', () => {
    it('returns sane metrics for level 1 (solvable, no jam)', () => {
        const m = measureDifficulty(loadLevel(1), { smartRuns: 4, randRuns: 2, skipPressure: true });
        expect(m.solvable).toBe(true);
        expect(m.fSmart).toBe(0);
        expect(m.score).toBeGreaterThanOrEqual(1);
        expect(m.score).toBeLessThanOrEqual(10);
    });
});
