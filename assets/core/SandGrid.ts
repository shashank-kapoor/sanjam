import type { PictureSpec } from './types';

export const EMPTY = 255;

/** Decode `picture.rle` rows ("<count><char>" runs) into plain strings. */
export function decodeRle(rle: string[]): string[] {
    return rle.map((row) => {
        let out = '';
        let i = 0;
        while (i < row.length) {
            let j = i;
            while (j < row.length && row.charCodeAt(j) >= 48 && row.charCodeAt(j) <= 57) j++;
            const count = Number(row.slice(i, j));
            out += row[j].repeat(count);
            i = j + 1;
        }
        return out;
    });
}

/** Encode plain rows (top-first strings) into `picture.rle` form. */
export function encodeRle(rows: string[]): string[] {
    return rows.map((row) => {
        let out = '';
        let i = 0;
        while (i < row.length) {
            let j = i;
            while (j < row.length && row[j] === row[i]) j++;
            out += `${j - i}${row[i]}`;
            i = j;
        }
        return out;
    });
}

/** Plain top-first rows from a spec, whichever encoding it uses. */
export function specRows(spec: PictureSpec): string[] {
    if (spec.rle && spec.rle.length > 0) return decodeRle(spec.rle);
    return spec.rows ?? [];
}

/** Deterministic 32-bit mix used for void-rise choices (no Math.random). */
function mix32(a: number, b: number): number {
    let h = (Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0xc2b2ae35, 0x27d4eb2f)) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    h = Math.imul(h, 0x297a2d39) >>> 0;
    h ^= h >>> 15;
    return h >>> 0;
}

/**
 * Granular sand model. Column cells are contiguous from the bottom:
 * `cells[x + y*w]` is a palette index for y < height[x], EMPTY above.
 * Removing a grain at the bottom of a column opens a void that rises
 * (grains slide down from straight/diagonally above), then the surface
 * slumps until no adjacent columns differ in height by 2 or more.
 *
 * `serial` counts removals so far and seeds the rise side-ties, so the
 * model is fully deterministic for a given removal sequence.
 * `payload` (optional) is a per-grain byte moved together with the cell;
 * the view uses it to keep each grain's shade stable as it moves.
 */
export class SandGrid {
    readonly w: number;
    readonly h: number;
    readonly nColors: number;
    readonly cells: Uint8Array;
    readonly height: Uint16Array;
    /** Optional per-grain payload (e.g. shade byte), moved with the grain. */
    payload: Uint8Array | null = null;
    /** Removals so far (cloned; seeds rise choices). */
    serial = 0;
    grainsLeft = 0;
    readonly remainingByColor: Uint32Array;
    /** Bottom-row grain count per palette index — incremental. */
    private readonly bottomCounts: Uint32Array;
    /** How much taller a same-colour neighbour must stand for the void to slide into it. */
    riseMinDrop: number;
    /** Surface slump switch (tests disable it to exercise void rise alone). */
    slumpEnabled = true;
    /** Columns written by the last removeBottom (for dirty-rect rendering). */
    readonly touched: number[] = [];

    constructor(w: number, h: number, nColors: number, riseMinDrop = 1) {
        this.w = w;
        this.h = h;
        this.nColors = nColors;
        this.riseMinDrop = riseMinDrop;
        this.cells = new Uint8Array(w * h).fill(EMPTY);
        this.height = new Uint16Array(w);
        this.remainingByColor = new Uint32Array(nColors);
        this.bottomCounts = new Uint32Array(nColors);
    }

    /**
     * Build from a level picture spec (palette char -> name).
     * Rows are top-first, given either literally (`rows`) or run-length
     * encoded (`rle`: "<count><char>" runs per row). '.' cells are skipped
     * so columns stay contiguous from the bottom.
     * Returns the grid plus the palette index -> name table.
     */
    static fromSpec(spec: PictureSpec, riseMinDrop = 1): { grid: SandGrid; colorNames: string[] } {
        const rows = specRows(spec);
        const h = rows.length;
        const w = h > 0 ? rows[0].length : 0;
        const colorNames: string[] = [];
        const indexOf = new Map<string, number>();
        for (const name of Object.values(spec.palette)) {
            if (!indexOf.has(name)) {
                indexOf.set(name, colorNames.length);
                colorNames.push(name);
            }
        }
        const grid = new SandGrid(w, h, colorNames.length, riseMinDrop);
        for (let x = 0; x < w; x++) {
            let n = 0;
            for (let r = h - 1; r >= 0; r--) { // bottom row first
                const ch = rows[r].charAt(x);
                if (ch === '.') continue;
                const idx = indexOf.get(spec.palette[ch]) ?? 0;
                grid.cells[x + n * w] = idx;
                n++;
            }
            grid.height[x] = n;
        }
        grid.recount();
        return { grid, colorNames };
    }

    /** Recompute grainsLeft / remaining / bottom counts from cells (after building). */
    private recount(): void {
        this.grainsLeft = 0;
        this.remainingByColor.fill(0);
        this.bottomCounts.fill(0);
        for (let x = 0; x < this.w; x++) {
            const hn = this.height[x];
            if (hn > 0) this.bottomCounts[this.cells[x]]++;
            for (let y = 0; y < hn; y++) {
                this.grainsLeft++;
                this.remainingByColor[this.cells[x + y * this.w]]++;
            }
        }
    }

    /** Palette index of the column's exposed grain (255 when empty). */
    bottomColor(x: number): number {
        return this.height[x] > 0 ? this.cells[x] : EMPTY;
    }

    /** Bitmask of palette indices currently exposed on the bottom row. */
    get activeColorMask(): number {
        let m = 0;
        for (let i = 0; i < this.nColors; i++) {
            if (this.bottomCounts[i] > 0) m |= 1 << i;
        }
        return m;
    }

    activeColors(): number[] {
        const out: number[] = [];
        for (let i = 0; i < this.nColors; i++) {
            if (this.bottomCounts[i] > 0) out.push(i);
        }
        return out;
    }

    /**
     * Remove the grain at (x, 0), return its palette index (255 when empty).
     * Then settle instantly: the void rises (hash of serial + y picks the
     * slide direction) and the surface slumps until |Δheight| <= 1.
     */
    removeBottom(x: number): number {
        if (this.height[x] === 0) return EMPTY;
        const w = this.w;
        const cells = this.cells;
        const height = this.height;
        const payload = this.payload;
        this.touched.length = 0;
        this.touched.push(x);

        const removed = cells[x];
        cells[x] = EMPTY;
        this.bottomCounts[removed]--;
        this.grainsLeft--;
        this.remainingByColor[removed]--;
        this.serial++;

        // 1. Void rise: the void climbs one row per step, possibly drifting
        //    one column sideways; whichever grain slid in leaves the void.
        //    A diagonal is eligible only when its colour matches the straight
        //    candidate's colour (or no straight candidate exists): a void can
        //    never receive a foreign colour between its column's layers, so
        //    each column's bottom->top colour ORDER is preserved.
        let vx = x, vy = 0;
        for (;;) {
            const ny = vy + 1;
            const up = ny < height[vx] ? vx : -1;
            const upCol = up >= 0 ? cells[up + ny * w] : EMPTY;
            const dl = vx > 0 && ny < height[vx - 1] ? vx - 1 : -1;
            const dr = vx < w - 1 && ny < height[vx + 1] ? vx + 1 : -1;
            const diagOK = (c: number): boolean => c >= 0 && (up < 0 || cells[c + ny * w] === upCol);
            // Height-seeking: the void climbs the tallest ELIGIBLE diagonal
            // that stands at least riseMinDrop above its own column;
            // otherwise it goes straight up. Pulling sand down from where
            // there is more of it makes neighbouring columns sink together,
            // which is what keeps the sinking surface a smooth funnel
            // instead of noisy single-column streaks. A side tie between the
            // two diagonals is broken by the hash of (serial, y).
            let best = -1;
            let bh = -1;
            for (const cand of [dl, dr]) {
                if (!diagOK(cand)) continue;
                if (height[cand] > bh) { bh = height[cand]; best = cand; }
            }
            if (diagOK(dl) && diagOK(dr) && height[dl] === height[dr]) {
                best = ((mix32(this.serial, ny) >>> 9) & 1) === 0 ? dl : dr;
                bh = height[best];
            }
            const cx = best >= 0 && bh - height[vx] >= this.riseMinDrop ? best : up;
            if (cx < 0) break;
            const src = cx + ny * w;
            const dst = vx + vy * w;
            const col = cells[src];
            cells[dst] = col;
            cells[src] = EMPTY;
            if (payload) payload[dst] = payload[src];
            if (vy === 0) this.bottomCounts[col]++; // the void's column gains a bottom grain
            this.touched.push(cx);
            vx = cx;
            vy = ny;
        }
        height[vx]--;
        this.touched.push(vx);

        // 2. Surface slump: grains slide off columns that stand 2+ above a
        //    neighbour until no adjacent pair differs by more than 1.
        if (!this.slumpEnabled) return removed;
        const work: number[] = [vx];
        while (work.length > 0) {
            const cx = work.pop()!;
            for (const n of [cx - 1, cx + 1]) { // left neighbour first
                if (n < 0 || n >= w) continue;
                let from = -1, to = -1;
                if (height[n] - height[cx] >= 2) { from = n; to = cx; }
                else if (height[cx] - height[n] >= 2) { from = cx; to = n; }
                if (from < 0) continue;
                const src = from + (height[from] - 1) * w;
                const dst = to + height[to] * w;
                const col = cells[src];
                cells[dst] = col;
                cells[src] = EMPTY;
                if (payload) payload[dst] = payload[src];
                if (height[from] === 1) this.bottomCounts[col]--; // column emptied
                if (height[to] === 0) this.bottomCounts[col]++;   // column gains a bottom
                height[from]--;
                height[to]++;
                this.touched.push(from, to);
                work.push(from, to);
                if (from - 1 >= 0) work.push(from - 1);
                if (from + 1 < w) work.push(from + 1);
                if (to - 1 >= 0) work.push(to - 1);
                if (to + 1 < w) work.push(to + 1);
            }
        }
        return removed;
    }

    /** FNV-1a over heights + cells (serial is added by the caller when needed). */
    hash(): number {
        let h = 0x811c9dc5;
        const add = (v: number): void => {
            h ^= v;
            h = Math.imul(h, 0x01000193) >>> 0;
        };
        const height = this.height, cells = this.cells;
        for (let i = 0; i < this.w; i++) {
            add(height[i] & 0xff);
            add(height[i] >>> 8);
        }
        for (let i = 0; i < cells.length; i++) add(cells[i]);
        return h >>> 0;
    }

    clone(): SandGrid {
        const g = new SandGrid(this.w, this.h, this.nColors, this.riseMinDrop);
        g.cells.set(this.cells);
        g.height.set(this.height);
        if (this.payload) {
            g.payload = new Uint8Array(this.payload.length);
            g.payload.set(this.payload);
        }
        g.serial = this.serial;
        g.slumpEnabled = this.slumpEnabled;
        g.grainsLeft = this.grainsLeft;
        g.remainingByColor.set(this.remainingByColor);
        g.bottomCounts.set(this.bottomCounts);
        return g;
    }
}
