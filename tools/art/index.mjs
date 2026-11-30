// generateScene(seed, colors, opts?) — a full-bleed picture using EXACTLY the
// given colours, smooth boundaries only.
//   n <= 100:  180x(120..150), each colour >= 2.5% of cells (16 families).
//   n >= 101 (opts.wide): 240x(170..200), each colour >= 1.2% (7 composite
//              families), complexity gate via opts.minRegions.
// Deterministic for a given seed.

import { COMPOSITES, COMPOSITE_NAMES } from './composites.mjs';
import { FAMILIES, FAMILY_NAMES } from './families.mjs';
import { LETTER, countRegions, mulberry32, PIC_W, rasterize } from './raster.mjs';

const MIN_SHARE = 0.025;

function shuffled(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/**
 * @returns {{rows: string[], palette: Object, family: string, h: number, w: number, regions: number}}
 * rows are top-first strings of palette letters.
 */
export function generateScene(seed, colors, opts = {}) {
    const rng = mulberry32(seed);
    const wide = opts.wide === true;
    const minShare = opts.minShare ?? MIN_SHARE;
    const minRegions = opts.minRegions ?? 0;
    const fams = wide ? COMPOSITES : FAMILIES;
    const names = wide ? COMPOSITE_NAMES : FAMILY_NAMES;
    const W = wide ? 240 : PIC_W;
    const famIdx = Math.floor(rng() * fams.length);
    const roles = shuffled(colors, rng);
    const scene = fams[famIdx](rng, roles);
    const total = W * scene.h;
    const grid = scene.grid ?? rasterize(scene, W);

    // Stamp a filled circle straight into the final grid (used by both repairs).
    const stamp = (cx, cy, r, color) => {
        for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(scene.h - 1, Math.ceil(cy + r)); y++) {
            for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
                if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) grid[y][x] = color;
            }
        }
    };
    const colorCounts = () => {
        const counts = new Map();
        for (const row of grid) for (const c of row) {
            if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
        }
        return counts;
    };

    // Coverage repair: inject blobs until every colour reaches the floor.
    for (let iter = 0; iter < 40; iter++) {
        const counts = colorCounts();
        const missing = colors.filter(c => (counts.get(c) ?? 0) / total < minShare);
        if (missing.length === 0) break;
        for (const c of missing) {
            const r = Math.ceil(Math.sqrt((0.04 * total) / Math.PI));
            stamp(14 + Math.floor(rng() * (W - 28)),
                Math.floor(scene.h * 0.45) + Math.floor(rng() * Math.floor(scene.h * 0.5)),
                Math.min(r, 22), c);
        }
    }

    // Complexity repair: sprinkle small blobs; each lands as its own region.
    let regions = countRegions(grid);
    for (let iter = 0; iter < 160 && regions < minRegions; iter++) {
        stamp(6 + Math.floor(rng() * (W - 12)), 6 + Math.floor(rng() * (scene.h - 12)),
            2 + Math.floor(rng() * 3), colors[Math.floor(rng() * colors.length)]);
        regions = countRegions(grid);
    }

    // Re-check coverage after the complexity repair overwrote some cells.
    for (let iter = 0; iter < 20; iter++) {
        const counts = colorCounts();
        const missing = colors.filter(c => (counts.get(c) ?? 0) < Math.ceil(minShare * total));
        if (missing.length === 0) break;
        for (const c of missing) {
            stamp(14 + Math.floor(rng() * (W - 28)),
                Math.floor(scene.h * 0.45) + Math.floor(rng() * Math.floor(scene.h * 0.5)),
                Math.ceil(Math.sqrt((0.02 * total) / Math.PI)), c);
        }
    }

    const counts = colorCounts();
    for (const c of colors) {
        if (!counts.has(c)) throw new Error(`colour ${c} missing after repair`);
    }
    for (const row of grid) for (const c of row) {
        if (!c) throw new Error('uncovered cell');
    }

    const palette = {};
    for (const c of colors) palette[LETTER[c]] = c;
    const rows = [];
    for (let y = scene.h - 1; y >= 0; y--) {
        rows.push(grid[y].map(c => LETTER[c]).join(''));
    }
    return { rows, palette, family: names[famIdx], h: scene.h, w: W, regions };
}
