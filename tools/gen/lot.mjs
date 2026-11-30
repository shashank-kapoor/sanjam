// Backward-construction lot generator: placing cars in reverse exit order
// guarantees a lot exit order exists (the reverse of placement order).
// A new car must have all its cells free AND a clear exit path to the grid
// edge through everything placed so far (later cars may sit in earlier
// cars' paths — they leave first).

import { mulberry32 } from '../art/raster.mjs';

const DIRS = [
    ['up', 0, 1], ['down', 0, -1], ['left', -1, 0], ['right', 1, 0],
    ['up-left', -1, 1], ['up-right', 1, 1], ['down-left', -1, -1], ['down-right', 1, -1],
];
const ORTHO = DIRS.slice(0, 4);
const DIAG = DIRS.slice(4);

/**
 * @returns cars in PLACEMENT order (reverse = a guaranteed exit order),
 * or null when the bound of retries is exhausted.
 */
export function genLot(seed, { w, h, carCount, len2Share, len3Share, diagShare, blocked }) {
    const rng = mulberry32(seed);
    const occ = new Set();          // 'x,y' -> car index or 'w' (wall)
    const key = (x, y) => `${x},${y}`;
    const inside = (x, y) => x >= 0 && x < w && y >= 0 && y < h;

    // blocked cells (walls): scattered, seeded
    const blockedCells = [];
    let bGuard = 0;
    while (blockedCells.length < blocked && bGuard++ < 500) {
        const bx = Math.floor(rng() * w), by = Math.floor(rng() * h);
        const k = key(bx, by);
        if (occ.has(k)) continue;
        occ.add(k);
        blockedCells.push([bx, by]);
    }

    const cars = [];
    let guard = 0;
    while (cars.length < carCount && guard++ < 4000) {
        const [dir, dx, dy] = rng() < diagShare
            ? DIAG[Math.floor(rng() * DIAG.length)]
            : ORTHO[Math.floor(rng() * ORTHO.length)];
        const r = rng();
        const len = r < len3Share ? 3 : r < len3Share + len2Share ? 2 : 1;
        const x = Math.floor(rng() * w), y = Math.floor(rng() * h);
        // car cells
        const cells = [];
        let ok = true;
        for (let i = 0; i < len; i++) {
            const cx = x + dx * i, cy = y + dy * i;
            if (!inside(cx, cy) || occ.has(key(cx, cy))) { ok = false; break; }
            cells.push([cx, cy]);
        }
        if (!ok) continue;
        // exit path from the front cell along dir to the edge
        let px = x + dx * len, py = y + dy * len;
        while (inside(px, py)) {
            if (occ.has(key(px, py))) { ok = false; break; }
            px += dx; py += dy;
        }
        if (!ok) continue;
        for (const [cx, cy] of cells) occ.add(key(cx, cy));
        cars.push({ x, y, len, dir });
    }
    if (cars.length < carCount) return null;
    return { cars, blocked: blockedCells };
}

/**
 * Dense variant for levels >= 101 (60-90 cars on 12x13/14). Same guarantee:
 * cars are returned in placement order; reversed it is a valid exit order.
 * Strategy: biased interior placements first, then a border sweep of
 * outward-pointing len-1 cars (their exit path is empty -> always legal),
 * then a near-border sweep. Occupied cells are capped at fillCap of the grid.
 */
export function genLotDense(seed, {
    w, h, carCount, len2Share, len3Share, diagShare, blocked, fillCap = 0.8,
}) {
    const rng = mulberry32(seed);
    const occ = new Set();
    const key = (x, y) => `${x},${y}`;
    const inside = (x, y) => x >= 0 && x < w && y >= 0 && y < h;
    const totalCells = w * h;
    let filled = 0;

    const blockedCells = [];
    let bGuard = 0;
    while (blockedCells.length < blocked && bGuard++ < 500) {
        const bx = Math.floor(rng() * w), by = Math.floor(rng() * h);
        const k = key(bx, by);
        if (occ.has(k)) continue;
        occ.add(k);
        blockedCells.push([bx, by]);
    }
    filled += blockedCells.length;

    const cells = (x, y, len, dx, dy) => {
        const out = [];
        for (let i = 0; i < len; i++) {
            const cx = x + dx * i, cy = y + dy * i;
            if (!inside(cx, cy) || occ.has(key(cx, cy))) return null;
            out.push([cx, cy]);
        }
        return out;
    };
    const pathClear = (x, y, len, dx, dy) => {
        let px = x + dx * len, py = y + dy * len;
        while (inside(px, py)) {
            if (occ.has(key(px, py))) return false;
            px += dx; py += dy;
        }
        return true;
    };

    const cars = [];
    const place = (x, y, len, dx, dy, dir) => {
        if (filled + len > fillCap * totalCells) return false;
        if (!cells(x, y, len, dx, dy) || !pathClear(x, y, len, dx, dy)) return false;
        for (let i = 0; i < len; i++) occ.add(key(x + dx * i, y + dy * i));
        filled += len;
        cars.push({ x, y, len, dir });
        return true;
    };

    // Phase A: biased random — interior positions, early picks lean len-3.
    const quota = carCount;
    let fails = 0;
    while (cars.length < quota && fails < 3000) {
        fails++;
        const [dir, dx, dy] = rng() < diagShare
            ? DIAG[Math.floor(rng() * DIAG.length)]
            : ORTHO[Math.floor(rng() * ORTHO.length)];
        let r = rng();
        // bias toward longer cars while the first half of the quota fills
        const longBias = cars.length < quota / 2 ? 0.5 : 1;
        const l2 = len2Share * longBias + len2Share * (1 - longBias);
        const l3 = len3Share * (1 + longBias);
        let len = r < l3 ? 3 : r < l3 + l2 ? 2 : 1;
        // cell budget nearly spent -> len-1 so the car-count quota still fills
        const budget = fillCap * totalCells - filled;
        if (budget < (quota - cars.length) * 1.5) len = 1;
        // interior bias: 70% of samples inside [1..w-2]x[1..h-2]
        let x, y;
        if (rng() < 0.7 && w > 2 && h > 2) {
            x = 1 + Math.floor(rng() * (w - 2));
            y = 1 + Math.floor(rng() * (h - 2));
        } else {
            x = Math.floor(rng() * w);
            y = Math.floor(rng() * h);
        }
        if (place(x, y, len, dx, dy, dir)) fails = 0;
    }

    // Phase B: border sweep — len-1 cars pointing out of the grid.
    if (cars.length < quota) {
        const rim = [];
        for (let x = 0; x < w; x++) { rim.push([x, 0]); rim.push([x, h - 1]); }
        for (let y = 1; y < h - 1; y++) { rim.push([0, y]); rim.push([w - 1, y]); }
        // seeded shuffle
        for (let i = rim.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [rim[i], rim[j]] = [rim[j], rim[i]];
        }
        for (const [x, y] of rim) {
            if (cars.length >= quota || filled + 1 > fillCap * totalCells) break;
            if (occ.has(key(x, y))) continue;
            // outward dirs whose first step leaves the grid
            const outs = DIRS.filter(([, dx, dy]) => !inside(x + dx, y + dy));
            for (const [dir, dx, dy] of outs.sort(() => rng() - 0.5)) {
                if (place(x, y, 1, dx, dy, dir)) break;
            }
        }
    }

    // Phase C: near-border len-1/2 with a clear outward path.
    if (cars.length < quota) {
        const cells2 = [];
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (!occ.has(key(x, y))) cells2.push([x, y]);
            }
        }
        for (let i = cells2.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [cells2[i], cells2[j]] = [cells2[j], cells2[i]];
        }
        for (const [x, y] of cells2) {
            if (cars.length >= quota || filled + 1 > fillCap * totalCells) break;
            for (const [dir, dx, dy] of DIRS) {
                if (place(x, y, 1, dx, dy, dir)) break;
            }
        }
    }
    return { cars, blocked: blockedCells };
}
