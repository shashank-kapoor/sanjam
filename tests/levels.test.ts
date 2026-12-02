import { describe, expect, it } from 'vitest';
import { Game } from '../assets/core/Game';
import { validateLevel } from '../assets/core/Level';
import { specRows } from '../assets/core/SandGrid';
import { solve } from '../assets/core/Solver';
import { loadLevels, settle } from './helpers';

const levels = loadLevels();

// Full solver check only for the hand-made ten plus every 10th level;
// all 120 are proven by replaying meta.solution below.
const SOLVER_IDS = new Set(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120],
);

describe('level files', () => {
    it('there are exactly 120 levels with ids 1..120', () => {
        expect(levels.map(l => l.id)).toEqual(
            Array.from({ length: 120 }, (_, i) => i + 1),
        );
    });

    for (const level of levels) {
        const wide = level.id >= 101;
        it(`level ${level.id} (${level.name}) passes validity checks`, () => {
            expect(validateLevel(level)).toEqual([]);
        });

        it(`level ${level.id} keeps capacity proportional to car length`, () => {
            const errors = validateLevel(level);
            expect(errors.filter(e => e.startsWith('capacity per cell varies too much'))).toEqual([]);
            const cars = new Game(level).cars;
            for (let len = 1; len < 3; len++) {
                const smaller = cars.filter(car => car.len === len).map(car => car.capacity);
                const larger = cars.filter(car => car.len === len + 1).map(car => car.capacity);
                if (smaller.length && larger.length) {
                    expect(Math.max(...smaller)).toBeLessThan(Math.min(...larger));
                }
            }
        });

        it(`level ${level.id} picture is hi-res sand art (full-bleed, exact colors)`, () => {
            const rows = specRows(level.picture);
            const w = wide ? 240 : 180;
            const hMin = wide ? 170 : 120, hMax = wide ? 200 : 150;
            expect(rows[0].length).toBe(w);
            expect(rows.length).toBeGreaterThanOrEqual(hMin);
            expect(rows.length).toBeLessThanOrEqual(hMax);
            for (const row of rows) {
                expect(row.length).toBe(w);
                expect(row).not.toContain('.');
            }
            const picColors = new Set(Object.values(level.picture.palette));
            const carColors = new Set(level.cars.map(c => c.color));
            expect(picColors).toEqual(carColors);
        });

        if (wide) {
            it(`level ${level.id} meets the 101-120 complexity + car-count gates`, () => {
                const minRegions = level.id <= 110 ? 60 : 90;
                expect(level.meta?.regions).toBeGreaterThanOrEqual(minRegions);
                const minCars = level.id <= 110 ? 60 : 70;
                expect(level.cars.length).toBeGreaterThanOrEqual(minCars);
            });
        }

        it(`level ${level.id} meta.solution replays to a win`, () => {
            const sol = level.meta?.solution;
            expect(Array.isArray(sol)).toBe(true);
            expect(sol!.length).toBeGreaterThan(0);
            const game = new Game(level);
            for (const carId of sol!) {
                if (game.status !== 'playing') break;
                game.tap(carId);
                settle(game);
            }
            settle(game);
            expect(game.status).toBe('won');
            if (level.id >= 2) {
                expect(level.meta?.jamReachable).toBe(true);
            }
        });

        if (SOLVER_IDS.has(level.id)) {
            it(`level ${level.id} is solvable (solver, sampled)`, { timeout: 120000 }, () => {
                const result = solve(new Game(level), { maxNodes: 200000 });
                expect(result.solvable).toBe(true);
                expect(result.taps.length).toBeGreaterThan(0);
                if (level.id >= 2) {
                    expect(result.jamReachable).toBe(true);
                }
                console.log(`level ${level.id}: nodes=${result.nodes}`);
            });
        }
    }
});
