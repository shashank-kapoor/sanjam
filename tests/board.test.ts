import { describe, expect, it } from 'vitest';
import { Board } from '../assets/core/Board';
import { Game } from '../assets/core/Game';
import type { LevelSpec } from '../assets/core/types';

describe('car cell occupancy', () => {
    it('straight car: up len 3 at (4,2) fills (4,2),(4,3),(4,4)', () => {
        expect(Board.cellsOf(4, 2, 3, 'up')).toEqual([
            { x: 4, y: 2 }, { x: 4, y: 3 }, { x: 4, y: 4 },
        ]);
    });

    it('diagonal car: up-right len 2 at (3,1) fills (3,1),(4,2)', () => {
        expect(Board.cellsOf(3, 1, 2, 'up-right')).toEqual([
            { x: 3, y: 1 }, { x: 4, y: 2 },
        ]);
    });
});

describe('path checks', () => {
    it('blocked by another car on the drive line', () => {
        const board = new Board({ w: 6, h: 6 });
        board.park(0, 1, 0, 1, 'up');
        board.park(1, 1, 2, 1, 'left');
        const res = board.pathCheck(1, 0, 1, 'up');
        expect(res.blocked).toBe(true);
        expect(res.cells).toBe(1); // cell (1,1) is free, (1,2) holds the blocker
    });

    it('blocked by a wall cell', () => {
        const board = new Board({ w: 6, h: 6, blocked: [[3, 1]] });
        board.park(0, 0, 1, 1, 'right');
        const res = board.pathCheck(0, 1, 1, 'right');
        expect(res.blocked).toBe(true);
        expect(res.cells).toBe(2); // (1,1) and (2,1) free, wall at (3,1)
    });

    it('clear path counts cells to the grid edge', () => {
        const board = new Board({ w: 6, h: 6 });
        board.park(0, 0, 0, 2, 'up');
        const res = board.pathCheck(0, 0, 2, 'up');
        expect(res).toEqual({ blocked: false, cells: 4, blockerId: null }); // front at y=1, four cells to y=5
    });

    it('diagonal car squeezes between cars that only touch its line at corners', () => {
        const board = new Board({ w: 7, h: 7 });
        // Diagonal up-right from (1,1): line is (2,2),(3,3),...
        board.park(0, 1, 1, 1, 'up-right');
        // Corner-touching cars beside the line: (2,1) and (1,2)
        board.park(1, 2, 1, 1, 'up');
        board.park(2, 1, 2, 1, 'right');
        const res = board.pathCheck(1, 1, 1, 'up-right');
        expect(res.blocked).toBe(false);
        expect(res.cells).toBe(5); // (2,2)..(6,6)
    });

    it('a car sitting on the diagonal line does block', () => {
        const board = new Board({ w: 7, h: 7 });
        board.park(0, 1, 1, 1, 'up-right');
        board.park(1, 3, 3, 1, 'down'); // sits on (3,3)
        const res = board.pathCheck(1, 1, 1, 'up-right');
        expect(res.blocked).toBe(true);
        expect(res.cells).toBe(1); // (2,2) free, (3,3) blocked
    });
});

describe('freed cells', () => {
    it('a second car can exit immediately after the blocker is tapped', () => {
        const level: LevelSpec = {
            id: 900,
            grid: { w: 4, h: 4, blocked: [] },
            roadCapacity: 3,
            picture: { palette: { R: 'red' }, rows: ['RRRR'] },
            cars: [
                { x: 0, y: 1, len: 1, dir: 'right', color: 'red' }, // exits along y=1... clear
                { x: 0, y: 0, len: 1, dir: 'up', color: 'red' },   // blocked by car 0? no: car0 is at (0,1)
            ],
        };
        // car1 at (0,0) points up; its path goes through (0,1) where car0 sits.
        const game = new Game(level);
        const bump = game.probeTap(1);
        expect(bump.kind).toBe('bump');
        expect(bump.kind === 'bump' && bump.blockerId === 0).toBe(true);
        expect(game.tap(0).kind).toBe('exit');
        expect(game.probeTap(1).kind).toBe('exit'); // freed at once, before it even leaves
        expect(game.tap(1).kind).toBe('exit');
    });
});
