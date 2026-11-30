// Composite scene families for levels >= 101 — denser, more detailed art at
// W = 240 x (170..200), rendered with exactly 7-8 colours (each >= 1.2% of
// cells), smooth boundaries, no feature thinner than 3 grains.
// Each family is (rng, C) -> { w, h, primitives } or { w, h, grid } where a
// `grid` is y=0-at-bottom colour names (mosaic/mandala/quilt build directly).

import { FAMILIES } from './families.mjs';
import { rasterize, resampleGrid } from './raster.mjs';

const W = 240;
const ci = (C, i) => C[((i % C.length) + C.length) % C.length];
const ri = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const rf = (rng, lo, hi) => lo + rng() * (hi - lo);
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

function waves(rng, n, aLo, aHi, wLo, wHi) {
    const w = [];
    for (let i = 0; i < n; i++) {
        w.push([rf(rng, aLo, aHi), rf(rng, wLo, wHi), rf(rng, 0, Math.PI * 2)]);
    }
    return w;
}

const layer = (color, base, wv = []) => ({ type: 'layer', color, base, waves: wv });
const circ = (color, cx, cy, r) => ({ type: 'circle', color, cx, cy, r });
const ell = (color, cx, cy, rx, ry) => ({ type: 'ellipse', color, cx, cy, rx, ry });
const rect = (color, x, y, w2, h2) => ({ type: 'rect', color, x, y, w: w2, h: h2 });
const poly = (color, pts) => ({ type: 'polygon', color, points: pts });
const tri = (x0, y0, x1, y1, x2, y2) => [[x0, y0], [x1, y1], [x2, y2]];

function zigzag(yPeak, yBase, period) {
    const pts = [];
    for (let x = 0; x <= W; x += 3) {
        const t = (x % period) / period;
        pts.push([x, yBase + (t < 0.5 ? t * 2 : 2 - t * 2) * (yPeak - yBase)]);
    }
    return pts;
}
function bandUnder(pts) {
    return [[0, 0]].concat(pts, [[W, 0]]);
}

function house(rng, prims, hx, gy, body, roof, trim, bw, bh) {
    const by = gy;
    prims.push(rect(body, hx - bw / 2, by, bw, bh));
    prims.push(poly(roof, tri(hx - bw / 2 - 5, by + bh, hx + bw / 2 + 5, by + bh, hx, by + bh + ri(rng, 12, 18))));
    prims.push(rect(trim, hx - 4, by, 8, ri(rng, 14, 20)));            // door
    const wy = by + bh - 18;
    for (const wx of [hx - bw / 2 + 5, hx + bw / 2 - 13]) {
        prims.push(rect(trim, wx, wy, 8, 8));                          // windows
    }
}

function tree(rng, prims, tx, gy, trunk, leaf) {
    const th = ri(rng, 10, 16);
    prims.push(rect(trunk, tx - 2, gy, 4, th));
    prims.push(circ(leaf, tx, gy + th + ri(rng, 4, 9), ri(rng, 8, 14)));
}

function flowerHead(rng, prims, fx, fy, r, petal, head) {
    for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        prims.push(circ(petal, fx + Math.cos(a) * (r + 4), fy + Math.sin(a) * (r + 4), r * 0.7));
    }
    prims.push(circ(head, fx, fy, r));
}

function fish(rng, prims, fx, fy, s, body, accent, eye) {
    const rx = 3 * s, ry = Math.round(1.6 * s);
    const flip = rng() < 0.5 ? -1 : 1;
    prims.push(ell(body, fx, fy, rx, ry));
    prims.push(poly(body, tri(fx - flip * rx, fy, fx - flip * (rx + 3 * s), fy + ry, fx - flip * (rx + 3 * s), fy - ry)));
    // stripe + top fin, both >= 3 grains thick
    prims.push(rect(accent, fx - 1, fy - ry, 3, ry * 2));
    prims.push(poly(accent, tri(fx - s, fy + ry - 1, fx + s, fy + ry - 1, fx, fy + ry + 2 * s)));
    prims.push(circ(eye, fx + flip * (rx - 2 * s), fy + Math.max(2, s - 1), 2));
}

// ---- a. Panorama -----------------------------------------------------------
function panorama(rng, C) {
    const h = ri(rng, 175, 200);
    const P = [layer(ci(C, 0), h)];                                   // sky
    P.push(circ(ci(C, 1), ri(rng, 30, 210), ri(rng, Math.floor(h * 0.72), h - 16), ri(rng, 12, 20))); // sun/moon
    for (let i = 0, n = ri(rng, 3, 6); i < n; i++) {                  // clouds
        const cx = ri(rng, 20, 220), cy = ri(rng, Math.floor(h * 0.62), h - 10);
        P.push(ell(ci(C, 2), cx, cy, ri(rng, 12, 22), ri(rng, 4, 7)));
    }
    for (let i = 0, n = ri(rng, 3, 6); i < n; i++) {                  // birds: 3-px V marks
        const bx = ri(rng, 20, 220), by = ri(rng, Math.floor(h * 0.7), h - 14);
        P.push(poly(ci(C, 3), [[bx - 4, by + 2], [bx, by - 2], [bx + 4, by + 2], [bx, by]]));
    }
    const farTop = ri(rng, Math.floor(h * 0.52), Math.floor(h * 0.66));
    P.push(poly(ci(C, 3), bandUnder(zigzag(farTop, farTop - ri(rng, 22, 36), ri(rng, 50, 80))))); // mountains
    // snow caps: small triangles on the peaks
    const period = 60;
    for (let x = period / 2; x < W; x += period) {
        P.push(poly(ci(C, 4), tri(x - 5, farTop - 8, x + 5, farTop - 8, x, farTop)));
    }
    const hillTop = ri(rng, Math.floor(h * 0.34), Math.floor(h * 0.46));
    P.push(layer(ci(C, 4), hillTop, waves(rng, 2, 3, 7, 60, 140)));   // mid hills
    const ground = ri(rng, 26, 40);
    P.push(layer(ci(C, 5), ground, waves(rng, 1, 2, 4, 70, 140)));    // foreground
    // river: s-curve band from hills to bottom
    const rx0 = ri(rng, 60, 160);
    const river = [];
    for (let y = hillTop; y >= 0; y -= 4) {
        const t = 1 - y / hillTop;
        river.push([rx0 + 30 * Math.sin(t * 4) - 6 - 10 * t, y]);
    }
    for (let y = 0; y <= hillTop; y += 4) {
        const t = 1 - y / hillTop;
        river.push([rx0 + 30 * Math.sin(t * 4) + 6 + 10 * t, y]);
    }
    P.push(poly(ci(C, 1), river));
    for (let i = 0, n = ri(rng, 5, 10); i < n; i++) {                 // trees
        tree(rng, P, ri(rng, 12, 228), ground + ri(rng, -4, 10), ci(C, 3), ci(C, 6));
    }
    for (let i = 0, n = ri(rng, 2, 4); i < n; i++) {                  // houses
        house(rng, P, 30 + i * 60 + ri(rng, -10, 10), ground - 4, ci(C, 7), ci(C, 6), ci(C, 2), ri(rng, 26, 36), ri(rng, 30, 44));
    }
    for (let i = 0, n = ri(rng, 4, 8); i < n; i++) {                  // bushes/flowers
        const bx = ri(rng, 10, 230);
        if (rng() < 0.5) P.push(circ(ci(C, 6), bx, ri(rng, 4, ground - 8), ri(rng, 4, 8)));
        else flowerHead(rng, P, bx, ri(rng, 6, ground - 10), ri(rng, 3, 5), ci(C, 7), ci(C, 1));
    }
    return { w: W, h, primitives: P, name: 'Panorama' };
}

// ---- b. Reef ---------------------------------------------------------------
function reef(rng, C) {
    const h = ri(rng, 170, 200);
    const P = [layer(ci(C, 0), h)];                                   // water
    for (let i = 0, n = ri(rng, 3, 5); i < n; i++) {                  // light rays
        const x0 = ri(rng, 0, W - 40);
        P.push(poly(ci(C, 1), [[x0, h], [x0 + 14, h], [x0 + 60, 40], [x0 + 40, 40]]));
    }
    const bed = ri(rng, 22, 36);
    P.push(layer(ci(C, 2), bed, waves(rng, 2, 2, 5, 60, 140)));       // sand
    for (let i = 0, n = ri(rng, 4, 7); i < n; i++) {                  // seaweed
        const sx = ri(rng, 8, 232), sh = ri(rng, 20, 55);
        P.push(rect(ci(C, 6), sx, bed - 2, 4, sh));
        P.push(circ(ci(C, 6), sx + 2, bed - 2 + sh, 4));
    }
    for (let i = 0, n = ri(rng, 3, 6); i < n; i++) {                  // corals
        const cx = ri(rng, 14, 226);
        for (let b = 0, nb = ri(rng, 2, 4); b < nb; b++) {
            P.push(rect(ci(C, 5), cx + b * 6 - 6, bed - 2, 4, ri(rng, 12, 26)));
            P.push(circ(ci(C, 5), cx + b * 6 - 4, bed + ri(rng, 12, 26), 4));
        }
    }
    for (let i = 0, n = ri(rng, 10, 16); i < n; i++) {                // fish
        fish(rng, P, ri(rng, 24, 216), ri(rng, bed + 24, h - 24), pick(rng, [3, 4, 5, 6]), ci(C, 3 + (i % 2)), ci(C, 4 + ((i + 1) % 3)), ci(C, 0));
        for (let b = 0; b < 2; b++) {                                 // bubbles
            P.push(circ(ci(C, 1), ri(rng, 10, 230), ri(rng, bed + 10, h - 12), 2 + b));
        }
    }
    return { w: W, h, primitives: P, name: 'Reef' };
}

// ---- c. City ---------------------------------------------------------------
function city(rng, C) {
    const h = ri(rng, 175, 200);
    const P = [layer(ci(C, 0), h)];                                   // night sky
    P.push(circ(ci(C, 1), ri(rng, 170, 220), h - ri(rng, 20, 36), ri(rng, 10, 16))); // moon
    for (let i = 0, n = ri(rng, 12, 24); i < n; i++) {                // stars
        P.push(circ(ci(C, 1), ri(rng, 6, 234), ri(rng, Math.floor(h * 0.55), h - 8), 2));
    }
    const road = ri(rng, 18, 26);
    const nB = ri(rng, 8, 14);
    let x = -4;
    for (let i = 0; i < nB && x < W - 8; i++) {                       // skyline
        const bw = ri(rng, 18, 34), bh = ri(rng, 60, Math.floor(h * 0.72));
        const bc = ci(C, 2 + i);
        P.push(rect(bc, x, road, bw, bh));
        // window grid: 4x5 px panes, 5 px gaps
        const wc = ci(C, 5);
        for (let wy = road + 8; wy + 6 < road + bh - 6; wy += 11) {
            for (let wx = x + 4; wx + 5 < x + bw - 3; wx += 10) {
                if (rng() < 0.72) P.push(rect(wc, wx, wy, 4, 5));
            }
        }
        if (rng() < 0.4) P.push(rect(ci(C, 6), x + bw / 2 - 2, road + bh, 4, ri(rng, 8, 16))); // antenna
        x += bw + ri(rng, 2, 8);
    }
    P.push(layer(ci(C, 6), road, waves(rng, 0, 0, 0, 1, 1)));         // road band
    for (let dx = 8; dx < W; dx += 28) {                              // lane marks
        P.push(rect(ci(C, 1), dx, Math.floor(road / 2) - 1, 12, 3));
    }
    if (rng() < 0.5) {                                                // bridge arc over the road
        P.push({ type: 'arc', color: ci(C, 7), cx: W / 2, cy: road - 40, rI: 56, rO: 62, a0: 0.1, a1: Math.PI - 0.1 });
    } else {                                                          // or a row of trees
        for (let tx = 16; tx < W; tx += 48) tree(rng, P, tx, road + 2, ci(C, 3), ci(C, 4));
    }
    return { w: W, h, primitives: P, name: 'City' };
}

// ---- d. Garden -------------------------------------------------------------
function garden(rng, C) {
    const h = ri(rng, 170, 200);
    const P = [layer(ci(C, 0), h)];                                   // sky
    P.push(circ(ci(C, 1), ri(rng, 30, 210), h - ri(rng, 16, 30), ri(rng, 12, 18))); // sun
    for (let i = 0, n = ri(rng, 2, 4); i < n; i++) {                  // clouds
        P.push(ell(ci(C, 2), ri(rng, 24, 216), ri(rng, Math.floor(h * 0.66), h - 12), ri(rng, 12, 20), ri(rng, 4, 6)));
    }
    const grass = ri(rng, 58, 78);
    P.push(layer(ci(C, 3), grass, waves(rng, 2, 2, 5, 60, 130)));     // meadow
    // picket fence along the grass line
    for (let fx = 0; fx < W; fx += 10) {
        P.push(rect(ci(C, 4), fx, grass - 4, 4, 16));
    }
    P.push(rect(ci(C, 4), 0, grass + 4, W, 3));
    for (let i = 0, n = ri(rng, 8, 15); i < n; i++) {                 // flowers
        const fx = ri(rng, 12, 228), kind = rng();
        const stemC = ci(C, 5);
        if (kind < 0.4) {                                             // round head flower
            const fy = grass + ri(rng, 14, 50);
            P.push(rect(stemC, fx - 1, grass - 2, 3, fy - grass + 4));
            flowerHead(rng, P, fx, fy, ri(rng, 4, 6), ci(C, 6), ci(C, 7));
        } else if (kind < 0.7) {                                      // tulip
            const fy = grass + ri(rng, 12, 40);
            P.push(rect(stemC, fx - 1, grass - 2, 3, fy - grass + 4));
            P.push(ell(ci(C, 6), fx, fy, 6, 8));
        } else {                                                      // bush of dots
            for (let b = 0; b < 5; b++) P.push(circ(ci(C, 7), fx + ri(rng, -8, 8), grass + ri(rng, 2, 18), ri(rng, 3, 5)));
        }
        // leaves
        P.push(ell(stemC, fx - 5, grass + 8, 5, 3));
    }
    for (let i = 0, n = ri(rng, 3, 6); i < n; i++) {                  // butterflies
        const bx = ri(rng, 20, 220), by = ri(rng, grass + 40, h - 30);
        P.push(ell(ci(C, 7), bx - 4, by, 4, 6));
        P.push(ell(ci(C, 7), bx + 4, by, 4, 6));
        P.push(rect(ci(C, 3), bx - 1, by - 6, 3, 12));
    }
    return { w: W, h, primitives: P, name: 'Garden' };
}

// ---- e. Mosaic (Voronoi stained glass + central motif) ---------------------
function mosaic(rng, C) {
    const h = ri(rng, 170, 200);
    const seeds = [];
    const nSeeds = ri(rng, 40, 80);
    for (let i = 0; i < nSeeds; i++) {
        seeds.push({ x: rng() * W, y: rng() * h, c: ci(C, i) });
    }
    const grid = Array.from({ length: h }, () => new Array(W));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < W; x++) {
            let best = 1e9, bi = 0;
            for (let i = 0; i < nSeeds; i++) {
                const d = (x - seeds[i].x) ** 2 + (y - seeds[i].y) ** 2;
                if (d < best) { best = d; bi = i; }
            }
            grid[y][x] = seeds[bi].c;
        }
    }
    // central motif stamped over the tessellation
    const motif = pick(rng, ['star', 'heart', 'bird']);
    const cx = W / 2, cy = h / 2, s = ri(rng, 26, 34);
    const mc = ci(C, nSeeds);
    const pts = [];
    if (motif === 'star') {
        for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
            const r = i % 2 === 0 ? s : s * 0.45;
            pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
    } else if (motif === 'heart') {
        for (let i = 0; i < 40; i++) {
            const t = (i / 40) * Math.PI * 2;
            pts.push([cx + (16 * Math.sin(t) ** 3 / 17) * s * 0.6,
                cy + ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17) * s * 0.6]);
        }
    } else {                                                          // bird
        pts.push([cx - s, cy], [cx - s * 0.3, cy + s * 0.5], [cx + s * 0.2, cy + s * 0.2],
            [cx + s, cy + s * 0.5], [cx + s * 0.4, cy - s * 0.1], [cx + s * 0.7, cy - s * 0.5],
            [cx + s * 0.1, cy - s * 0.4], [cx - s * 0.4, cy - s * 0.5]);
    }
    const scene = { h, primitives: [layer(ci(C, 0), h), poly(mc, pts)] };
    const over = rasterize(scene, W);
    for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) if (over[y][x] === mc) grid[y][x] = mc;
    return { w: W, h, grid, name: 'Mosaic' };
}

// ---- f. Mandala ------------------------------------------------------------
function mandala(rng, C) {
    const h = ri(rng, 170, 200);
    const cx = W / 2, cy = h / 2;
    const maxR = Math.min(cx, cy) - 2;
    const nBands = ri(rng, 6, 10);
    const bandW = maxR / nBands;
    const petals = pick(rng, [6, 8, 10, 12]);
    const bg = ci(C, 0);
    const grid = Array.from({ length: h }, () => new Array(W));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < W; x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            const r = Math.hypot(dx, dy);
            if (r >= maxR) { grid[y][x] = ci(C, nBands); continue; }
            const band = Math.floor(r / bandW);
            const a = Math.atan2(dy, dx) + Math.PI;
            // each band splits into `petals` angular sectors; alternating
            // bands offset by half a sector -> many distinct regions
            const off = (band % 2) * 0.5;
            const sector = Math.floor((a / (2 * Math.PI)) * petals + off) % petals;
            grid[y][x] = band === 0 ? ci(C, 1) : ci(C, 1 + ((band + sector) % (C.length - 1)));
        }
    }
    void bg;
    return { w: W, h, grid, name: 'Mandala' };
}

// ---- g. Quilt (3x2 mini-scenes behind borders) ------------------------------
function quilt(rng, C) {
    const h = ri(rng, 175, 195);
    const border = ri(rng, 5, 7);
    const cols = 3, rows = 2;
    const cw = Math.floor((W - border * (cols + 1)) / cols);
    const ch = Math.floor((h - border * (rows + 1)) / rows);
    const bc = ci(C, 0);
    const grid = Array.from({ length: h }, () => new Array(W).fill(bc));
    const picks = [];
    for (let i = 0; i < cols * rows; i++) {
        let f;
        do { f = Math.floor(rng() * FAMILIES.length); } while (picks.includes(f));
        picks.push(f);
    }
    picks.forEach((famIdx, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        // palette roles reshuffled per panel from a subset of C
        const sub = C.slice(1).sort(() => rng() - 0.5);
        const scene = FAMILIES[famIdx](rng, [bc, ...sub]);
        const sg = rasterize(scene);
        const small = resampleGrid(sg, cw, ch);
        const ox = border + col * (cw + border);
        const oy = border + (rows - 1 - row) * (ch + border);   // row 0 = top of picture
        for (let y = 0; y < ch; y++) {
            for (let x2 = 0; x2 < cw; x2++) {
                grid[oy + y][ox + x2] = small[y][x2];
            }
        }
    });
    return { w: W, h, grid, name: 'Quilt' };
}

export const COMPOSITES = [panorama, reef, city, garden, mosaic, mandala, quilt];
export const COMPOSITE_NAMES = ['Panorama', 'Reef', 'City', 'Garden', 'Mosaic', 'Mandala', 'Quilt'];
