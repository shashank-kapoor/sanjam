import { describe, expect, it } from 'vitest';
import { EMPTY, SandGrid } from '../assets/core/SandGrid';
import { Game } from '../assets/core/Game';
import { loadBlueTrap, settle } from './helpers';

/** Mulberry32-style deterministic PRNG (test-local, no Math.random). */
function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function flatSpec(w: number, h: number, colors: string[]) {
    const palette: Record<string, string> = {};
    colors.forEach((c, i) => { palette[String.fromCharCode(65 + i)] = c; });
    const keys = Object.keys(palette);
    const rows: string[] = [];
    for (let r = 0; r < h; r++) {
        rows.push(Array.from({ length: w }, (_, i) => keys[(r + i) % keys.length]).join(''));
    }
    return { palette, rows };
}

/** True flat layers: colors[0] is the bottom band, colors[n-1] the top band. */
function layerSpec(w: number, h: number, colors: string[]) {
    const palette: Record<string, string> = {};
    colors.forEach((c, i) => { palette[String.fromCharCode(65 + i)] = c; });
    const keys = Object.keys(palette);
    const th = Math.floor(h / colors.length);
    const rows: string[] = [];
    for (let r = 0; r < h; r++) { // spec rows are top-first
        const layer = Math.min(colors.length - 1, Math.floor(r / th));
        rows.push(keys[colors.length - 1 - layer].repeat(w));
    }
    return { palette, rows };
}

/** Column's bottom->top colour sequence with consecutive duplicates collapsed. */
function collapsedSeq(g: SandGrid, x: number): number[] {
    const out: number[] = [];
    for (let y = 0; y < g.height[x]; y++) {
        const c = g.cells[x + y * g.w];
        if (out.length === 0 || out[out.length - 1] !== c) out.push(c);
    }
    return out;
}

/** Every column: grains contiguous from y=0, EMPTY above, |Δheight| <= 1. */
function checkInvariant(g: SandGrid, slopeBound: boolean): void {
    for (let x = 0; x < g.w; x++) {
        for (let y = 0; y < g.h; y++) {
            const v = g.cells[x + y * g.w];
            if (y < g.height[x]) expect(v).not.toBe(EMPTY);
            else expect(v).toBe(EMPTY);
        }
        if (slopeBound && x > 0) {
            expect(Math.abs(g.height[x] - g.height[x - 1])).toBeLessThanOrEqual(1);
        }
    }
}

function bruteBottomCounts(g: SandGrid): Map<number, number> {
    const m = new Map<number, number>();
    for (let x = 0; x < g.w; x++) {
        if (g.height[x] === 0) continue;
        const v = g.cells[x];
        m.set(v, (m.get(v) ?? 0) + 1);
    }
    return m;
}

describe('SandGrid', () => {
    it('conserves grains per colour (minus removals)', () => {
        const { grid } = SandGrid.fromSpec(flatSpec(24, 30, ['red', 'blue', 'yellow']));
        const initial = new Map<number, number>();
        for (let i = 0; i < grid.nColors; i++) initial.set(i, grid.remainingByColor[i]);
        const removed = new Map<number, number>();
        const rand = lcg(42);
        for (let i = 0; i < 500; i++) {
            const x = Math.floor(rand() * grid.w);
            const c = grid.removeBottom(x);
            if (c === EMPTY) continue;
            removed.set(c, (removed.get(c) ?? 0) + 1);
        }
        let total = 0;
        for (let i = 0; i < grid.nColors; i++) {
            expect(grid.remainingByColor[i]).toBe(
                (initial.get(i) ?? 0) - (removed.get(i) ?? 0),
            );
            total += grid.remainingByColor[i];
        }
        expect(total).toBe(grid.grainsLeft);
        let inGrid = 0;
        for (const v of grid.cells) if (v !== EMPTY) inGrid++;
        expect(inGrid).toBe(grid.grainsLeft);
    });

    it('keeps contiguity and the <=1 slope bound through long removal runs', () => {
        const { grid } = SandGrid.fromSpec(flatSpec(30, 24, ['red', 'blue']));
        const rand = lcg(7);
        for (let i = 0; i < 400; i++) {
            grid.removeBottom(Math.floor(rand() * grid.w));
            checkInvariant(grid, true);
        }
    });

    it('is deterministic: same removal sequence -> identical cells and hash', () => {
        const a = SandGrid.fromSpec(flatSpec(16, 20, ['red', 'blue', 'green'])).grid;
        const b = SandGrid.fromSpec(flatSpec(16, 20, ['red', 'blue', 'green'])).grid;
        const rand = lcg(99);
        const seq = Array.from({ length: 200 }, () => Math.floor(rand() * 16));
        for (const x of seq) { a.removeBottom(x); b.removeBottom(x); }
        expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
        expect(Array.from(a.height)).toEqual(Array.from(b.height));
        expect(a.hash()).toBe(b.hash());
        expect(a.serial).toBe(b.serial);
    });

    it('activeColors matches a brute-force bottom-row scan after each removal', () => {
        const { grid } = SandGrid.fromSpec(flatSpec(20, 18, ['red', 'blue', 'yellow', 'green']));
        const rand = lcg(5);
        const check = (): void => {
            const brute = [...bruteBottomCounts(grid).keys()].sort();
            expect(grid.activeColors().sort()).toEqual(brute);
            let mask = 0;
            for (const i of brute) mask |= 1 << i;
            expect(grid.activeColorMask).toBe(mask);
        };
        check();
        for (let i = 0; i < 300; i++) {
            grid.removeBottom(Math.floor(rand() * grid.w));
            check();
        }
    });

    it('payload bytes travel with their grain', () => {
        const { grid } = SandGrid.fromSpec(flatSpec(10, 10, ['red', 'blue']));
        grid.payload = new Uint8Array(grid.w * grid.h);
        const rand = lcg(3);
        for (let i = 0; i < grid.payload.length; i++) {
            grid.payload[i] = grid.cells[i] === EMPTY ? 0 : 1 + Math.floor(rand() * 200);
        }
        // collect grain ids by colour bucket before removals
        const before = new Map<number, number[]>();
        for (let x = 0; x < grid.w; x++) {
            for (let y = 0; y < grid.height[x]; y++) {
                const i = x + y * grid.w;
                const c = grid.cells[i];
                const list = before.get(c) ?? [];
                list.push(grid.payload[i]);
                before.set(c, list);
            }
        }
        for (let i = 0; i < 80; i++) grid.removeBottom(Math.floor(rand() * grid.w));
        const after = new Map<number, number[]>();
        for (let x = 0; x < grid.w; x++) {
            for (let y = 0; y < grid.height[x]; y++) {
                const i = x + y * grid.w;
                const c = grid.cells[i];
                const list = after.get(c) ?? [];
                list.push(grid.payload[i]);
                after.set(c, list);
            }
        }
        for (const [c, ids] of before) {
            // kept payloads per colour are a sub-multiset of the originals
            const kept = (after.get(c) ?? []).slice().sort((p, q) => p - q);
            const pool = ids.slice().sort((p, q) => p - q);
            for (const id of kept) {
                const idx = pool.indexOf(id);
                expect(idx).toBeGreaterThanOrEqual(0);
                pool.splice(idx, 1);
            }
        }
    });

    /**
     * The same-colour diagonal rule guarantees a void can never receive a
     * foreign colour between its column's surviving layers: each column's
     * collapsed colour sequence keeps its original order, possibly shortened
     * from the ends. The one legal exception is the no-straight-candidate
     * diagonal at a void's top, which can append a foreign colour ON TOP —
     * so the check is: greedily match the sequence against the original;
     * elements that stop matching (the surface-deposited tail) must never be
     * followed by one that still matches (that would mean an interior insert).
     */
    for (const slump of [false, true]) {
        it(`preserves each column's layer order under void rise (slump=${slump})`, () => {
            const { grid } = SandGrid.fromSpec(layerSpec(40, 30, ['red', 'green', 'blue']));
            grid.slumpEnabled = slump;
            const orig: number[][] = [];
            for (let x = 0; x < grid.w; x++) orig.push(collapsedSeq(grid, x));
            const rand = lcg(17);
            const check = (): void => {
                for (let x = 0; x < grid.w; x++) {
                    let j = 0;
                    let tailed = false;
                    for (const c of collapsedSeq(grid, x)) {
                        if (!tailed) {
                            while (j < orig[x].length && orig[x][j] !== c) j++;
                            if (j < orig[x].length) { j++; continue; }
                            tailed = true;
                        } else {
                            expect(orig[x].slice(j).includes(c)).toBe(false);
                        }
                    }
                }
            };
            for (let i = 0; i < 2000; i++) {
                grid.removeBottom(Math.floor(rand() * grid.w));
                if (i % 40 === 0) check();
            }
            check();
        });
    }

    it('replay: a grid fed the Game collect sequence matches the game grid', () => {
        const level = loadBlueTrap();
        const game = new Game(level);
        const replay = SandGrid.fromSpec(level.picture, game.cfg.riseMinDrop).grid;
        const feed = (): void => {
            for (const e of game.drainEvents()) {
                if (e.type === 'collect') {
                    for (let k = 0; k < e.count; k++) replay.removeBottom(e.col);
                }
            }
        };
        game.tap(1);
        game.tap(0);
        settle(game); feed();
        game.tap(2);
        settle(game); feed();
        game.tap(3);
        settle(game); feed();
        expect(game.status).toBe('won');
        expect(replay.hash()).toBe(game.picture.grid.hash());
        expect(replay.serial).toBe(game.picture.grid.serial);
        expect(replay.grainsLeft).toBe(0);
    });

    it('clone copies every mutable field and stays independent', () => {
        const { grid } = SandGrid.fromSpec(flatSpec(12, 14, ['red', 'blue']));
        grid.payload = new Uint8Array(grid.w * grid.h).fill(9);
        const rand = lcg(11);
        for (let i = 0; i < 40; i++) grid.removeBottom(Math.floor(rand() * grid.w));
        const c = grid.clone();
        expect(c.hash()).toBe(grid.hash());
        expect(c.serial).toBe(grid.serial);
        expect(Array.from(c.payload!)).toEqual(Array.from(grid.payload!));
        let x = -1;
        for (let i = 0; i < grid.w; i++) if (grid.bottomColor(i) !== EMPTY) { x = i; break; }
        expect(x).toBeGreaterThanOrEqual(0);
        c.removeBottom(x);
        expect(c.hash()).not.toBe(grid.hash());
        expect(c.serial).not.toBe(grid.serial);
    });
});
