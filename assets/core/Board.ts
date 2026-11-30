import { DIR_VEC } from './types';
import type { Dir, GridSpec } from './types';

export interface CellPos { x: number; y: number }

export interface PathResult {
    /** True when a car or wall cell sits on the drive line inside the grid. */
    blocked: boolean;
    /**
     * Cells the car can drive forward before the blocker (when blocked) or
     * before passing the grid edge (when clear).
     */
    cells: number;
    /** Id of the blocking parked car, or null when blocked by a wall cell. */
    blockerId: number | null;
}

const key = (x: number, y: number): number => y * 1000 + x;

/**
 * The lot. Tracks which cells are walls and which parked car sits on each
 * cell. Cars that are exiting / on the road occupy no cells (a car's cells
 * free the instant it starts exiting).
 */
export class Board {
    readonly w: number;
    readonly h: number;
    private readonly walls = new Set<number>();
    private readonly occ = new Map<number, number>(); // cellKey -> carId
    /** carId -> cells it occupies (only meaningful while parked). */
    private readonly carCells = new Map<number, CellPos[]>();

    constructor(spec: GridSpec) {
        this.w = spec.w;
        this.h = spec.h;
        for (const b of spec.blocked ?? []) {
            const x = Array.isArray(b) ? b[0] : b.x;
            const y = Array.isArray(b) ? b[1] : b.y;
            if (this.inside(x, y)) this.walls.add(key(x, y));
        }
    }

    inside(x: number, y: number): boolean {
        return x >= 0 && y >= 0 && x < this.w && y < this.h;
    }

    isWall(x: number, y: number): boolean {
        return this.walls.has(key(x, y));
    }

    occupant(x: number, y: number): number {
        return this.occ.get(key(x, y)) ?? -1;
    }

    /** Cells a car of the given footprint occupies: rear at (x,y), len cells toward dir. */
    static cellsOf(x: number, y: number, len: number, dir: Dir): CellPos[] {
        const v = DIR_VEC[dir];
        const cells: CellPos[] = [];
        for (let i = 0; i < len; i++) {
            cells.push({ x: x + v.dx * i, y: y + v.dy * i });
        }
        return cells;
    }

    park(carId: number, x: number, y: number, len: number, dir: Dir): CellPos[] {
        const cells = Board.cellsOf(x, y, len, dir);
        this.carCells.set(carId, cells);
        for (const c of cells) this.occ.set(key(c.x, c.y), carId);
        return cells;
    }

    free(carId: number): void {
        const cells = this.carCells.get(carId);
        if (!cells) return;
        for (const c of cells) this.occ.delete(key(c.x, c.y));
        this.carCells.delete(carId);
    }

    cellsOfCar(carId: number): CellPos[] {
        return this.carCells.get(carId) ?? [];
    }

    /**
     * Walk the drive line from the car's front cell until the grid edge.
     * Only cells exactly on the line block (corner-touching cars don't).
     */
    pathCheck(x: number, y: number, len: number, dir: Dir): PathResult {
        const v = DIR_VEC[dir];
        const fx = x + v.dx * (len - 1);
        const fy = y + v.dy * (len - 1);
        let cx = fx + v.dx;
        let cy = fy + v.dy;
        let cells = 0;
        while (this.inside(cx, cy)) {
            if (this.isWall(cx, cy) || this.occ.has(key(cx, cy))) {
                const occId = this.occupant(cx, cy);
                return { blocked: true, cells, blockerId: occId >= 0 ? occId : null };
            }
            cells++;
            cx += v.dx;
            cy += v.dy;
        }
        return { blocked: false, cells, blockerId: null };
    }
}
