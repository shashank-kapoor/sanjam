import { describe, expect, it } from 'vitest';
import { Game } from '../assets/core/Game';
import { assignCapacities } from '../assets/core/Level';
import { Picture } from '../assets/core/Picture';
import type { LevelSpec } from '../assets/core/types';

function makeLevel(grains: number, cars: LevelSpec['cars']): LevelSpec {
    return {
        id: 901,
        grid: { w: 8, h: 8, blocked: [] },
        roadCapacity: 5,
        picture: { palette: { R: 'red' }, rows: ['R'.repeat(grains)] },
        cars,
    };
}

const sixRedCars: LevelSpec['cars'] = [
    { x: 0, y: 0, len: 1, dir: 'up', color: 'red' },
    { x: 1, y: 0, len: 1, dir: 'up', color: 'red' },
    { x: 2, y: 0, len: 1, dir: 'up', color: 'red' },
    { x: 3, y: 0, len: 1, dir: 'up', color: 'red' },
    { x: 4, y: 0, len: 3, dir: 'up', color: 'red' },
    { x: 6, y: 0, len: 3, dir: 'up', color: 'red' },
];

describe('car capacity', () => {
    it('spec example: 300 grains over 4 smalls + 2 buses -> 30 and 90', () => {
        const level = makeLevel(300, sixRedCars);
        const caps = assignCapacities(level, Picture.fromSpec(level.picture));
        expect(caps).toEqual([30, 30, 30, 30, 90, 90]);
        // through Game too
        const game = new Game(level);
        expect(game.cars.map(c => c.capacity)).toEqual([30, 30, 30, 30, 90, 90]);
    });

    it('remainder goes to the longest car, first in file on a tie', () => {
        // 302 grains, unit 30 -> base 300, remainder 2 -> first bus gets +2.
        const level = makeLevel(302, sixRedCars);
        const caps = assignCapacities(level, Picture.fromSpec(level.picture));
        expect(caps).toEqual([30, 30, 30, 30, 92, 90]);
    });

    it('remainder with a single car of the color', () => {
        const level = makeLevel(7, [
            { x: 0, y: 0, len: 2, dir: 'up', color: 'red' },
        ]);
        const caps = assignCapacities(level, Picture.fromSpec(level.picture));
        expect(caps).toEqual([7]); // unit 3 -> 6, remainder 1 -> 7
    });

    it('capacities always add up to the grain count per color', () => {
        const level: LevelSpec = {
            id: 902,
            grid: { w: 8, h: 8, blocked: [] },
            roadCapacity: 5,
            picture: { palette: { R: 'red', B: 'blue' }, rows: ['RRRRRBBBBBB'] },
            cars: [
                { x: 0, y: 0, len: 1, dir: 'up', color: 'red' },
                { x: 1, y: 0, len: 2, dir: 'up', color: 'red' },
                { x: 3, y: 0, len: 1, dir: 'up', color: 'blue' },
                { x: 4, y: 0, len: 3, dir: 'up', color: 'blue' },
            ],
        };
        const game = new Game(level);
        const sums = new Map<string, number>();
        for (const c of game.cars) sums.set(c.color, (sums.get(c.color) ?? 0) + c.capacity);
        expect(sums.get('red')).toBe(5);
        expect(sums.get('blue')).toBe(6);
    });
});
