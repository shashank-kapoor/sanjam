import { Board } from './Board';
import { Picture } from './Picture';
import { specRows } from './SandGrid';
import { DIRS } from './types';
import type { CarSpec, LevelSpec } from './types';

export const MAX_UNIT_RATIO = 1.4;

/**
 * Validity checks 1-7 of the Rules Spec (check 6 is the solver).
 * Returns a list of human-readable errors; [] means valid.
 */
export function validateLevel(level: LevelSpec): string[] {
    const errors: string[] = [];
    const grid = level.grid;
    if (!grid || !Number.isInteger(grid.w) || !Number.isInteger(grid.h) || grid.w < 1 || grid.h < 1) {
        errors.push('grid must have positive integer w and h');
        return errors;
    }
    if (!level.picture ||
        (!Array.isArray(level.picture.rows) && !Array.isArray(level.picture.rle)) ||
        specRows(level.picture).length === 0) {
        errors.push('picture must have at least one row');
        return errors;
    }
    const picRows = specRows(level.picture);
    const picW = picRows[0].length;
    if (picW === 0) errors.push('picture rows must be non-empty');
    picRows.forEach((row, r) => {
        if (row.length !== picW) errors.push(`picture row ${r} has length ${row.length}, expected ${picW}`);
        for (const ch of row) {
            if (ch !== '.' && !(ch in level.picture.palette)) {
                errors.push(`picture row ${r} uses '${ch}' which is not in the palette`);
                break;
            }
        }
    });
    for (const [k, v] of Object.entries(level.picture.palette)) {
        if (typeof v !== 'string' || v.length === 0) errors.push(`palette key '${k}' has no color name`);
    }
    const cap = level.roadCapacity ?? 5;
    if (!Number.isInteger(cap) || cap < 1) errors.push('roadCapacity must be a positive integer');
    if (!Array.isArray(level.cars) || level.cars.length === 0) {
        errors.push('level has no cars');
        return errors;
    }

    // Check 1: cars inside the grid, no overlap with cars or blocked cells.
    const board = new Board(grid);
    const used = new Set<number>();
    for (const b of grid.blocked ?? []) {
        const bx = Array.isArray(b) ? b[0] : b.x;
        const by = Array.isArray(b) ? b[1] : b.y;
        if (!board.inside(bx, by)) errors.push(`blocked cell (${bx},${by}) is outside the grid`);
        else used.add(by * 1000 + bx);
    }
    const cellKey = (x: number, y: number): number => y * 1000 + x;
    level.cars.forEach((car: CarSpec, i: number) => {
        if (!Number.isInteger(car.x) || !Number.isInteger(car.y)) {
            errors.push(`car ${i} has non-integer position`);
            return;
        }
        if (car.len !== 1 && car.len !== 2 && car.len !== 3) {
            errors.push(`car ${i} has invalid len ${car.len} (must be 1, 2 or 3)`);
            return;
        }
        if (DIRS.indexOf(car.dir) < 0) {
            errors.push(`car ${i} has invalid dir '${car.dir}'`);
            return;
        }
        for (const c of Board.cellsOf(car.x, car.y, car.len, car.dir)) {
            if (!board.inside(c.x, c.y)) {
                errors.push(`car ${i} (${car.color} ${car.dir} at ${car.x},${car.y}) sticks out of the grid`);
                return;
            }
            if (board.isWall(c.x, c.y)) {
                errors.push(`car ${i} sits on blocked cell (${c.x},${c.y})`);
                return;
            }
            if (used.has(cellKey(c.x, c.y))) {
                errors.push(`car ${i} overlaps another car or wall at (${c.x},${c.y})`);
                return;
            }
        }
        for (const c of Board.cellsOf(car.x, car.y, car.len, car.dir)) used.add(cellKey(c.x, c.y));
    });
    if (errors.length > 0) return errors;

    // Check 2: every car color is in the picture, every picture color has a car.
    const picture = Picture.fromSpec(level.picture);
    const pictureColors = new Set<string>();
    for (const idx of picture.grid.cells) {
        if (idx !== 255) pictureColors.add(picture.colorNames[idx]);
    }
    const carColors = new Set<string>();
    for (const car of level.cars) {
        carColors.add(car.color);
        if (!pictureColors.has(car.color)) {
            errors.push(`car color '${car.color}' never appears in the picture`);
        }
    }
    pictureColors.forEach((c) => {
        if (!carColors.has(c)) errors.push(`picture color '${c}' has no car`);
    });

    // Check 3: grains per color >= total length of that color's cars.
    const units: number[] = [];
    carColors.forEach((color) => {
        const grains = picture.grainsLeftOfColor(color);
        let lenSum = 0;
        for (const car of level.cars) if (car.color === color) lenSum += car.len;
        if (grains < lenSum) {
            errors.push(`color '${color}': ${grains} grains < ${lenSum} total car length`);
        }
        if (lenSum > 0) units.push(Math.floor(grains / lenSum));
    });

    // Check 7: all colours have comparable grains per car-length unit.
    if (units.length > 1) {
        const minUnit = Math.min(...units);
        const maxUnit = Math.max(...units);
        const ratio = minUnit > 0 ? maxUnit / minUnit : Infinity;
        if (ratio > MAX_UNIT_RATIO) {
            const shown = Number.isFinite(ratio) ? ratio.toFixed(3) : String(ratio);
            errors.push(`capacity per cell varies too much across colours (ratio ${shown} > ${MAX_UNIT_RATIO})`);
        }
    }

    // Check 4: at least one car can exit on the first tap.
    level.cars.forEach((car, i) => board.park(i, car.x, car.y, car.len, car.dir));
    let canExit = false;
    for (const car of level.cars) {
        if (!board.pathCheck(car.x, car.y, car.len, car.dir).blocked) { canExit = true; break; }
    }
    if (!canExit) errors.push('no car can exit on the first tap');

    // Check 5: at least one car's color is active when the level starts.
    const active = picture.activeColors();
    let anyActive = false;
    active.forEach((c) => { if (carColors.has(c)) anyActive = true; });
    if (!anyActive) errors.push('no car color is active at level start');

    return errors;
}

/** Capacity split for one color: returns per-car capacities in car order. */
export function assignCapacities(level: LevelSpec, picture: Picture): number[] {
    const caps = new Array<number>(level.cars.length).fill(0);
    const byColor = new Map<string, number[]>();
    level.cars.forEach((car, i) => {
        const list = byColor.get(car.color) ?? [];
        list.push(i);
        byColor.set(car.color, list);
    });
    byColor.forEach((ids, color) => {
        const grains = picture.grainsLeftOfColor(color);
        let lenSum = 0;
        for (const i of ids) lenSum += level.cars[i].len;
        const unit = lenSum > 0 ? Math.floor(grains / lenSum) : 0;
        let remainder = grains - unit * lenSum;
        for (const i of ids) caps[i] = level.cars[i].len * unit;
        if (remainder > 0) {
            // Longest car of the color; first in file on a tie.
            let best = ids[0];
            for (const i of ids) if (level.cars[i].len > level.cars[best].len) best = i;
            caps[best] += remainder;
        }
    });
    return caps;
}
