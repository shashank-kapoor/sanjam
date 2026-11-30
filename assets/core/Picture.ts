import { EMPTY, SandGrid } from './SandGrid';
import type { PictureSpec } from './types';

/**
 * Sand picture — thin color-name wrapper over a granular SandGrid.
 * The exposed grain of a column is its bottom cell; taking it settles the
 * grid instantly (void rise + surface slump). `initial` holds an immutable
 * snapshot for the win artwork.
 */
export class Picture {
    readonly grid: SandGrid;
    /** Palette index -> color name. */
    readonly colorNames: string[];
    /** Immutable snapshot of the starting sand (for the finished artwork). */
    private readonly initialCells: Uint8Array;
    private readonly initialHeight: Uint16Array;

    constructor(grid: SandGrid, colorNames: string[], takeSnapshot = true) {
        this.grid = grid;
        this.colorNames = colorNames;
        this.initialCells = takeSnapshot ? grid.cells.slice() : new Uint8Array(0);
        this.initialHeight = takeSnapshot ? grid.height.slice() : new Uint16Array(0);
    }

    static fromSpec(spec: PictureSpec, riseMinDrop = 1): Picture {
        const { grid, colorNames } = SandGrid.fromSpec(spec, riseMinDrop);
        return new Picture(grid, colorNames);
    }

    get w(): number { return this.grid.w; }
    get h(): number { return this.grid.h; }
    get grainsLeft(): number { return this.grid.grainsLeft; }

    /** Color of the column's exposed (bottom) grain, or null when empty. */
    exposedColor(c: number): string | null {
        const idx = this.grid.bottomColor(c);
        return idx === EMPTY ? null : this.colorNames[idx];
    }

    /** Set of colors currently exposed on the bottom row. */
    activeColors(): Set<string> {
        const out = new Set<string>();
        for (const i of this.grid.activeColors()) out.add(this.colorNames[i]);
        return out;
    }

    /** Remove the exposed grain of column c (settles instantly). Returns its color or null. */
    take(c: number): string | null {
        const idx = this.grid.removeBottom(c);
        return idx === EMPTY ? null : this.colorNames[idx];
    }

    grainsLeftOfColor(color: string): number {
        const i = this.colorNames.indexOf(color);
        return i < 0 ? 0 : this.grid.remainingByColor[i];
    }

    /** Iterate the initial snapshot: fn(x, y, paletteIndex). y = 0 at the bottom. */
    forEachInitial(fn: (x: number, y: number, idx: number) => void): void {
        for (let x = 0; x < this.grid.w; x++) {
            for (let y = 0; y < this.initialHeight[x]; y++) {
                fn(x, y, this.initialCells[x + y * this.grid.w]);
            }
        }
    }

    /** Deep copy (cells, heights, counters, serial — no payload unless set). */
    clone(): Picture {
        return new Picture(this.grid.clone(), this.colorNames, false);
    }
}
