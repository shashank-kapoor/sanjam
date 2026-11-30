// Seeded scene families for generated sand art. Each family is
// (rng, C) -> { h, primitives } where C is the level's colour list in a
// seeded order; roles index C by position (extras wrap with ci()).
// y = 0 at the BOTTOM of the picture; x in [0, 180].

import {
    PIC_W, altBand, chevronBand, chevronStrip, heart, sCurveLeftRegion,
    slantBand, tri, zigzagEdge,
} from './raster.mjs';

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

// ---- 16 families ----------------------------------------------------------

// 1. Wavy dunes: stacked horizontal bands with sinusoidal boundaries.
function dunes(rng, C) {
    const h = ri(rng, 120, 150);
    const prims = [];
    const nBands = Math.min(C.length, ri(rng, 3, 4));
    let base = h;
    for (let i = 0; i < nBands; i++) {
        const color = ci(C, C.length - 1 - i); // top band gets the LAST colour
        base = i === 0 ? h : base - ri(rng, 26, 48);
        prims.push({ type: 'layer', color, base, waves: i === 0 ? [] : waves(rng, 2, 1.5, 6, 24, 130) });
    }
    // extra colours -> floating blobs on the dominant band
    for (let i = nBands; i < C.length + 1; i++) {
        prims.push({ type: 'circle', color: ci(C, C.length - 1 - i), cx: ri(rng, 20, 160), cy: ri(rng, h * 0.55, h * 0.85), r: ri(rng, 8, 15) });
    }
    return { h, primitives: prims, name: 'Dunes' };
}

// 2. Slanted strata: parallel diagonal bands.
function strata(rng, C) {
    const h = ri(rng, 120, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const slope = ri(rng, -46, 46);
    const n = Math.max(2, C.length - 1);
    let top = h - ri(rng, 18, 34);
    const order = [...C.slice(1)].sort(() => rng() - 0.5);
    for (let i = 0; i < n; i++) {
        const thick = ri(rng, 24, 42);
        const t = slope + ri(rng, -14, 14);
        const yT0 = Math.min(h, top), yT1 = Math.min(h, top + t);
        const yB0 = Math.max(0, top - thick), yB1 = Math.max(0, top - thick + t);
        prims.push({ type: 'polygon', color: order[i % order.length], points: slantBand(yT0, yT1, yB0, yB1) });
        top -= thick;
        if (top <= 0) break;
    }
    if (top > 0) prims.push({ type: 'layer', color: ci(C, 0), base: 0, waves: [] });
    return { h, primitives: prims, name: 'Strata' };
}

// 3. Chevron zigzag layers.
function chevrons(rng, C) {
    const h = ri(rng, 120, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const period = pick(rng, [40, 60, 90]);
    const n = Math.max(2, C.length - 1);
    let top = h - ri(rng, 14, 30);
    for (let i = 0; i < n; i++) {
        const thick = ri(rng, 20, 34);
        const amp = ri(rng, 8, 16);
        const bot = Math.max(0, top - thick);
        if (bot <= 0) {
            prims.push({ type: 'polygon', color: ci(C, i + 1), points: chevronBand(top, top - amp, period) });
        } else {
            prims.push({ type: 'polygon', color: ci(C, i + 1), points: chevronStrip(top, top - amp, bot, bot - amp, period) });
        }
        top -= thick;
        if (top <= 0) break;
    }
    return { h, primitives: prims, name: 'Chevrons' };
}

// 4. Alternating mounds: ground + rows of dome-capped segments.
function mounds(rng, C) {
    const h = ri(rng, 120, 145);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const rows = Math.min(Math.max(1, C.length - 2), 3);
    const bandH = Math.floor((h * 0.62) / rows);
    const seq = [];
    const segW = pick(rng, [30, 36, 45]);
    const segs = Math.ceil(PIC_W / segW);
    for (let r = rows - 1; r >= 0; r--) {
        const yLo = r * bandH, yHi = yLo + bandH;
        for (let i = 0; i < segs; i++) seq.push(ci(C, 1 + ((i + r) % (C.length - 1))));
        prims.push(...altBand(seq.slice(-segs), yLo, yHi, segW, ri(rng, 7, 12)));
        if (r === 0) prims.push({ type: 'layer', color: ci(C, 1), base: 0, waves: [] });
    }
    return { h, primitives: prims, name: 'Mounds' };
}

// 5. Sunset: sky + sun circle + wavy sea/dunes + optional cloud band.
function sunset(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    // sun/moon
    prims.push({ type: 'circle', color: ci(C, 2), cx: ri(rng, 40, 140), cy: ri(rng, h * 0.62, h * 0.82), r: ri(rng, 14, 24) });
    // sea or dune base
    const seaBase = ri(rng, 40, 62);
    prims.push({ type: 'layer', color: ci(C, 1), base: seaBase, waves: waves(rng, 2, 2, 5, 30, 90) });
    // foreground band
    if (C.length >= 4) {
        prims.push({ type: 'layer', color: ci(C, 3), base: ri(rng, 14, 26), waves: waves(rng, 1, 2, 4, 40, 100) });
    }
    for (let i = 4; i < C.length; i++) {
        prims.push({ type: 'ellipse', color: ci(C, i), cx: ri(rng, 30, 150), cy: ri(rng, h * 0.6, h * 0.85), rx: ri(rng, 14, 26), ry: ri(rng, 4, 7) });
    }
    return { h, primitives: prims, name: 'Sunset' };
}

// 6. Mountain range: sky + two jagged ridges + snow caps.
function mountains(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    // far ridge
    const farPeak = ri(rng, Math.floor(h * 0.6), Math.floor(h * 0.8));
    prims.push({ type: 'polygon', color: ci(C, 2), points: chevronBand(farPeak, farPeak - ri(rng, 18, 30), ri(rng, 40, 70)) });
    // near ridge (taller, bigger zigzag)
    const nearPeak = ri(rng, Math.floor(h * 0.35), Math.floor(h * 0.55));
    prims.push({ type: 'polygon', color: ci(C, 1), points: chevronBand(nearPeak, nearPeak - ri(rng, 22, 34), ri(rng, 30, 55)) });
    // foothills ground
    if (C.length >= 4) {
        prims.push({ type: 'layer', color: ci(C, 3), base: ri(rng, 10, 22), waves: waves(rng, 1, 1.5, 3, 50, 110) });
    }
    for (let i = 4; i < C.length; i++) {
        prims.push({ type: 'circle', color: ci(C, i), cx: ri(rng, 20, 160), cy: ri(rng, h * 0.75, h * 0.9), r: ri(rng, 6, 10) });
    }
    return { h, primitives: prims, name: 'Mountains' };
}

// 7. Seascape with sailboat.
function seascape(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    // sun
    if (C.length >= 4) {
        prims.push({ type: 'circle', color: ci(C, 3), cx: ri(rng, 120, 160), cy: ri(rng, h * 0.7, h * 0.85), r: ri(rng, 12, 20) });
    }
    // sea
    const seaBase = ri(rng, 45, 60);
    prims.push({ type: 'layer', color: ci(C, 1), base: seaBase, waves: waves(rng, 2, 2, 4.5, 25, 60) });
    // boat: hull + mast + two sails
    const bx = ri(rng, 60, 120);
    const boat = ci(C, 2);
    prims.push({ type: 'polygon', color: boat, points: [[bx - 40, seaBase + 4], [bx + 40, seaBase + 4], [bx + 28, seaBase - 14], [bx - 28, seaBase - 14]] });
    prims.push({ type: 'rect', color: boat, x: bx - 2, y: seaBase + 4, w: 4, h: ri(rng, 40, 56) });
    const mastTop = seaBase + 4 + ri(rng, 40, 56);
    prims.push({ type: 'polygon', color: boat, points: tri(bx - 4, seaBase + 6, bx - 4, mastTop - 4, bx - 36, seaBase + 8) });
    prims.push({ type: 'polygon', color: boat, points: tri(bx + 4, seaBase + 6, bx + 4, mastTop - 12, bx + 34, seaBase + 8) });
    for (let i = 4; i < C.length; i++) {
        // fish/blob under the sea or extra sun
        prims.push({ type: 'ellipse', color: ci(C, i), cx: ri(rng, 20, 160), cy: ri(rng, 12, seaBase - 14), rx: ri(rng, 10, 18), ry: ri(rng, 4, 7) });
    }
    return { h, primitives: prims, name: 'Seascape' };
}

// 8. Rolling hills with trees.
function hills(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 34, 52);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 2, 4, 9, 55, 120) });
    // trees: trunk rect + canopy circle
    const nTrees = Math.min(C.length - 2 + 2, 6);
    for (let i = 0; i < nTrees; i++) {
        const tx = ri(rng, 18, 162);
        const tc = ci(C, 2 + i);
        const cr = ri(rng, 10, 16);
        const base = ground + ri(rng, -2, 10);
        prims.push({ type: 'rect', color: tc, x: tx - 2, y: base, w: 4, h: ri(rng, 10, 16) });
        prims.push({ type: 'circle', color: tc, cx: tx, cy: base + ri(rng, 14, 22) + cr, r: cr });
    }
    return { h, primitives: prims, name: 'Hills' };
}

// 9. Houses in a row.
function houses(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 18, 30);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 1, 2, 4, 60, 110) });
    const n = Math.min(3, Math.max(1, C.length - 2));
    const xs = n === 1 ? [90] : n === 2 ? [58, 126] : [46, 90, 134];
    xs.forEach((hx, i) => {
        const body = ci(C, 2 + i);
        const roof = ci(C, 3 + i);
        const bw = ri(rng, 34, 46), bh = ri(rng, 44, 66);
        const by = ground - 4;
        prims.push({ type: 'rect', color: body, x: hx - bw / 2, y: by, w: bw, h: bh });
        prims.push({ type: 'polygon', color: roof, points: tri(hx - bw / 2 - 6, by + bh, hx + bw / 2 + 6, by + bh, hx, by + bh + ri(rng, 16, 24)) });
        prims.push({ type: 'rect', color: roof, x: hx - 6, y: by, w: 12, h: ri(rng, 20, 30) });
        prims.push({ type: 'rect', color: ci(C, 4 + i), x: hx - bw / 2 + 7, y: by + bh - 22, w: 11, h: 11 });
        prims.push({ type: 'rect', color: ci(C, 4 + i), x: hx + bw / 2 - 18, y: by + bh - 22, w: 11, h: 11 });
    });
    return { h, primitives: prims, name: 'Houses' };
}

// 10. Flowers on a meadow.
function flowers(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 30, 46);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 2, 3, 7, 50, 110) });
    const n = Math.min(3, Math.max(1, C.length - 2));
    const xs = n === 1 ? [90] : n === 2 ? [60, 122] : [48, 90, 132];
    xs.forEach((fx, i) => {
        const stemC = ci(C, 1);
        const petal = ci(C, 2 + i);
        const head = ci(C, 3 + i);
        const fy = ground + ri(rng, 26, 46);
        const r = ri(rng, 9, 13);
        prims.push({ type: 'rect', color: stemC, x: fx - 2, y: ground - 2, w: 4, h: fy - ground + 4 });
        prims.push({ type: 'ellipse', color: stemC, cx: fx - 9, cy: ground + 12, rx: 9, ry: 4 });
        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            prims.push({ type: 'circle', color: petal, cx: fx + Math.cos(a) * (r + 5), cy: fy + Math.sin(a) * (r + 5), r: r * 0.75 });
        }
        prims.push({ type: 'circle', color: head, cx: fx, cy: fy, r });
    });
    return { h, primitives: prims, name: 'Flowers' };
}

// 11. Hearts and balloons over a field.
function hearts(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 16, 30);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 1, 2, 4, 60, 110) });
    const n = Math.min(5, Math.max(2, C.length - 1));
    for (let i = 0; i < n; i++) {
        const cx = 25 + Math.floor((155 / Math.max(1, n - 1)) * i) + ri(rng, -8, 8);
        const cy = ri(rng, Math.floor(h * 0.55), Math.floor(h * 0.82));
        if (rng() < 0.55) {
            prims.push({ type: 'polygon', color: ci(C, 2 + i), points: heart(cx, cy, ri(rng, 12, 18)) });
        } else {
            const bw = ri(rng, 12, 16), bh = ri(rng, 15, 20);
            prims.push({ type: 'ellipse', color: ci(C, 2 + i), cx, cy, rx: bw, ry: bh });
            prims.push({ type: 'rect', color: ci(C, 2 + i), x: cx - 1, y: cy - bh - 20, w: 2, h: 20 });
        }
    }
    return { h, primitives: prims, name: 'Hearts' };
}

// 12. Cactus desert.
function desert(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 30, 48);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 2, 3, 8, 70, 140) });
    if (C.length >= 4) {
        prims.push({ type: 'circle', color: ci(C, 3), cx: ri(rng, 120, 160), cy: ri(rng, h * 0.7, h * 0.86), r: ri(rng, 13, 20) });
    }
    const n = Math.min(4, Math.max(2, C.length));
    for (let i = 0; i < n; i++) {
        const cx = 22 + i * Math.floor(136 / (n - 1)) + ri(rng, -6, 6);
        const cc = ci(C, 2 + i);
        const stemH = ri(rng, 30, 55);
        prims.push({ type: 'rect', color: cc, x: cx - 5, y: ground - 4, w: 10, h: stemH });
        // arms
        const ay = ground + ri(rng, 10, stemH - 12);
        const aw = ri(rng, 10, 16);
        prims.push({ type: 'rect', color: cc, x: cx + 5, y: ay, w: aw, h: 8 });
        prims.push({ type: 'rect', color: cc, x: cx + 5 + aw - 5, y: ay, w: 5, h: ri(rng, 14, 22) });
        if (rng() < 0.7) {
            prims.push({ type: 'rect', color: cc, x: cx - 5 - aw, y: ay + 8, w: aw, h: 8 });
            prims.push({ type: 'rect', color: cc, x: cx - 5 - aw, y: ay + 8, w: 5, h: ri(rng, 12, 20) });
        }
    }
    return { h, primitives: prims, name: 'Desert' };
}

// 13. Giant mushroom(s).
function mushroom(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 24, 38);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 1, 2, 5, 60, 110) });
    const n = Math.min(2, Math.max(1, C.length - 2));
    const xs = n === 1 ? [90] : [62, 124];
    xs.forEach((mx, i) => {
        const cap = ci(C, 2 + i);
        const stem = ci(C, 3 + i);
        const stemW = ri(rng, 16, 24), stemH = ri(rng, 30, 44);
        const capRx = ri(rng, 30, 44), capRy = ri(rng, 18, 26);
        const sy = ground - 4;
        prims.push({ type: 'rect', color: stem, x: mx - stemW / 2, y: sy, w: stemW, h: stemH });
        prims.push({ type: 'ellipse', color: stem, cx: mx, cy: sy + stemH, rx: stemW * 0.8, ry: 8 });
        prims.push({ type: 'ellipse', color: cap, cx: mx, cy: sy + stemH + capRy - 6, rx: capRx, ry: capRy });
        // dots on the cap
        for (let k = 0; k < 4; k++) {
            const dx = [-0.55, -0.15, 0.2, 0.55][k] * capRx;
            prims.push({ type: 'circle', color: stem, cx: mx + dx, cy: sy + stemH + capRy - 4 + (k % 2) * 6, r: ri(rng, 4, 7) });
        }
    });
    return { h, primitives: prims, name: 'Mushroom' };
}

// 14. Fish underwater.
function underwater(rng, C) {
    const h = ri(rng, 125, 150);
    // water fills everything; seabed at bottom
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const bed = ri(rng, 16, 28);
    prims.push({ type: 'layer', color: ci(C, 1), base: bed, waves: waves(rng, 1, 2, 4, 60, 120) });
    // fish: ellipse body + tail triangle + bubbles
    const n = Math.min(4, Math.max(1, C.length - 2));
    for (let i = 0; i < n; i++) {
        const fc = ci(C, 2 + i);
        const fx = ri(rng, 30, 150), fy = ri(rng, bed + 25, h - 30);
        const rx = ri(rng, 14, 20), ry = ri(rng, 7, 11);
        const flip = rng() < 0.5 ? -1 : 1;
        prims.push({ type: 'ellipse', color: fc, cx: fx, cy: fy, rx, ry });
        prims.push({ type: 'polygon', color: fc, points: tri(fx - flip * rx, fy, fx - flip * (rx + 14), fy + ry, fx - flip * (rx + 14), fy - ry) });
        prims.push({ type: 'circle', color: ci(C, 0), cx: fx + flip * (rx - 6), cy: fy + 3, r: 2.5 });
        // bubbles rising from the fish
        for (let b = 0; b < 2; b++) {
            prims.push({ type: 'circle', color: ci(C, 1), cx: fx + flip * (rx + 6) + b * 8, cy: fy + 12 + b * 12, r: 2 + b });
        }
    }
    return { h, primitives: prims, name: 'Reef' };
}

// 15. Rainbow arcs over hills.
function rainbow(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    const ground = ri(rng, 22, 38);
    prims.push({ type: 'layer', color: ci(C, 1), base: ground, waves: waves(rng, 2, 3, 7, 60, 120) });
    // concentric arcs centred below the horizon line
    const cx = ri(rng, 60, 120), cy = ground - 8;
    const n = Math.min(C.length - 1, ri(rng, 3, 6));
    let rO = ri(rng, 95, 115);
    const band = ri(rng, 7, 11);
    for (let i = 0; i < n; i++) {
        prims.push({ type: 'arc', color: ci(C, 2 + i), cx, cy, rI: rO - band, rO, a0: 0.05, a1: Math.PI - 0.05 });
        rO -= band;
    }
    return { h, primitives: prims, name: 'Rainbow' };
}

// 16. Planets and rings in a night sky.
function planets(rng, C) {
    const h = ri(rng, 125, 150);
    const prims = [{ type: 'layer', color: ci(C, 0), base: h, waves: [] }];
    // big ringed planet
    const px = ri(rng, 55, 125), py = ri(rng, h * 0.55, h * 0.75), pr = ri(rng, 24, 34);
    prims.push({ type: 'circle', color: ci(C, 1), cx: px, cy: py, r: pr });
    // ring: wide flat ellipse band behind + in front
    const tilt = rf(rng, -0.5, 0.5);
    prims.push({ type: 'arc', color: ci(C, 2), cx: px, cy: py + tilt * pr, rI: pr + 6, rO: pr + 16, a0: -Math.PI, a1: Math.PI });
    // small planets/moons + stars
    const n = Math.min(5, Math.max(2, C.length - 1));
    for (let i = 0; i < n; i++) {
        prims.push({ type: 'circle', color: ci(C, 3 + i), cx: ri(rng, 16, 164), cy: ri(rng, Math.floor(h * 0.4), h - 10), r: ri(rng, 5, 13) });
    }
    return { h, primitives: prims, name: 'Planets' };
}

export const FAMILIES = [
    dunes, strata, chevrons, mounds, sunset, mountains, seascape, hills,
    houses, flowers, hearts, desert, mushroom, underwater, rainbow, planets,
];

export const FAMILY_NAMES = [
    'Dunes', 'Strata', 'Chevrons', 'Mounds', 'Sunset', 'Mountains', 'Seascape',
    'Hills', 'Houses', 'Flowers', 'Hearts', 'Desert', 'Mushroom', 'Reef',
    'Rainbow', 'Planets',
];
