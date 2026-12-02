// Side-on toy cars in a 3/4 oblique view — one sprite set per heading.
// Each car is a tiny 3D model (rounded lower body, chamfered glasshouse,
// cylinder wheels) projected obliquely: the ground footprint stays exactly on
// the grid cells and height rises up-screen, so cars heading left/right show
// their full side profile, cars heading down show the grille/headlights and
// cars heading up show the tail. Car space: forward = +x, lateral = +y,
// up = +z; world = SVG canvas (u right, v down) + z.
// Layers per model+heading: shadow, under (far wheels), body (greyscale ->
// tinted), detail (glass, lights, near wheels, roof arrow — untinted).

export const CAR_CELL = 256;          // authoring units per grid cell
export const RENDER_SCALE = 0.625;    // PNG px per authoring unit (160 px/cell)
export const CANVAS = { 1: 576, 2: 800, 3: 1056 };
export const HEADINGS = ['r', 'u', 'd', 'ur', 'dr', 'ul', 'dl', 'l'];

/** SVG rotation (deg) that points car-space +x along the heading. */
const ANG = { r: 0, ur: -45, dr: 45, u: -90, d: 90, ul: -135, dl: 135, l: 180 };
export const DIR_HEADING = {
    right: 'r', up: 'u', down: 'd', left: 'l',
    'up-right': 'ur', 'down-right': 'dr', 'up-left': 'ul', 'down-left': 'dl',
};

const K = 0.80;                        // screen px up per unit of height
const VIEW = norm([0, K, 1]);          // toward the camera (south + up)
const LIGHT = norm([-0.45, -0.35, 0.82]);
const BODY_W = 196;                    // ~76% of a cell
const BODY_W_D = 136;                  // diagonals are slimmer (notch-cell neighbours)
const SHORTEN_D = 12;
const OL = '#3A3A3A';
const OLW = 6;

/**
 * Model proportions as fractions of the body length (x, tail = -0.5) and
 * absolute heights. cab: glasshouse footprint [rear, front] at the beltline
 * and at the roof. wheel: radius, axle positions.
 */
const M = {
    1: { // bubbly compact
        bl: CAR_CELL - 30, z0: 14, z1: 74, z2: 146, rc: 0.30,
        cabB: [-0.38, 0.21], cabT: [-0.26, 0.05], cabWb: 0.90, cabWt: 0.62,
        R: 30, ax: [-0.29, 0.29], pillars: [],
    },
    2: { // sedan
        bl: 2 * CAR_CELL - 34, z0: 14, z1: 78, z2: 148, rc: 0.24,
        cabB: [-0.26, 0.18], cabT: [-0.16, 0.03], cabWb: 0.90, cabWt: 0.64,
        R: 34, ax: [-0.31, 0.31], pillars: [-0.06],
    },
    3: { // van / minibus
        bl: 3 * CAR_CELL - 36, z0: 16, z1: 84, z2: 182, rc: 0.20,
        cabB: [-0.49, 0.27], cabT: [-0.48, 0.17], cabWb: 0.94, cabWt: 0.76,
        R: 38, ax: [-0.33, 0.34], pillars: [-0.25, -0.01],
    },
};

/* ---------------------------------- math ---------------------------------- */

function norm(v) { const l = Math.hypot(...v); return v.map(c => c / l); }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const mean = (pts) => pts.reduce((s, p) => s.map((c, i) => c + p[i] / pts.length), pts[0].map(() => 0));
const toPath = (pts) => `M ${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L ')} Z`;
const grey = (t) => { const g = Math.round(255 * Math.max(0, Math.min(1, t))); return `rgb(${g},${g},${g})`; };

function rot2(p, rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}

function bbox(pts) {
    return pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])],
        [1e9, 1e9, -1e9, -1e9]);
}

function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Rounded rectangle outline (car space, CCW from rear-left), seg pts per corner. */
function roundRect(x0, x1, hw, r, seg = 6) {
    const out = [];
    const corners = [[x1 - r, -hw + r, -90], [x1 - r, hw - r, 0], [x0 + r, hw - r, 90], [x0 + r, -hw + r, 180]];
    for (const [cx, cy, a0] of corners) {
        for (let i = 0; i <= seg; i++) {
            const a = (a0 + 90 * i / seg) * Math.PI / 180;
            out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
    }
    return out;
}

/** Chamfered rectangle (8 vertices; face order: side-, chamfer, front, chamfer, side+, chamfer, rear, chamfer). */
function chamferRect(x0, x1, hw, c) {
    return [[x0 + c, -hw], [x1 - c, -hw], [x1, -hw + c], [x1, hw - c], [x1 - c, hw], [x0 + c, hw], [x0, hw - c], [x0, -hw + c]];
}

/* -------------------------------- projection ------------------------------- */

function frameOf(m, h) {
    const C = CANVAS[m];
    const diag = h.length === 2;
    const a = ANG[h] * Math.PI / 180;
    const hw = (diag ? BODY_W_D : BODY_W) / 2;
    const bl = M[m].bl - 2 * (diag ? SHORTEN_D : 0);
    const w2s = (p) => { // car-space 3D -> world (u, v, z)
        const [u, v] = rot2([p[0], p[1]], a);
        return [u + C / 2, v + C / 2, p[2]];
    };
    const proj = (p) => { const w = w2s(p); return [w[0], w[1] - K * w[2]]; };
    const nrm = (n) => { const [u, v] = rot2([n[0], n[1]], a); return [u, v, n[2]]; };
    return { C, a, hw, bl, diag, w2s, proj, nrm, md: M[m] };
}

/** Outward normal (car space) of a planar polygon belonging to a solid centred at c. */
function faceNormal(pts, c) {
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])];
    }
    n = norm(n);
    if (dot(n, sub(mean(pts), c)) < 0) n = n.map(x => -x);
    return n;
}

/** Loft between two equal-length outlines; returns visible faces (+ index). */
function loft(F, bot, z0, top, z1) {
    const B = bot.map(p => [p[0], p[1], z0]), T = top.map(p => [p[0], p[1], z1]);
    const c = mean(B.concat(T));
    const faces = [];
    for (let i = 0; i < B.length; i++) {
        const j = (i + 1) % B.length;
        const pts = [B[i], B[j], T[j], T[i]];
        const n = faceNormal(pts, c);
        const nw = F.nrm(n);
        const vis = dot(nw, VIEW);
        if (vis > 1e-3) faces.push({ i, pts, n, nw, vis });
    }
    const topN = F.nrm([0, 0, 1]);
    return { faces, top: { pts: T, nw: topN }, all: B.concat(T) };
}

const shade = (nw, base = 0.62, k = 0.42) => base + k * Math.max(0, dot(nw, LIGHT));

/* --------------------------------- model ---------------------------------- */

function model(m, h) {
    const F = frameOf(m, h);
    const { hw, bl, md } = F;
    const x0 = -bl / 2, x1 = bl / 2;
    const r = Math.min(md.rc * 2 * hw, bl * 0.3);
    const lowerBot = roundRect(x0, x1, hw, r);
    const lowerTop = roundRect(x0 + 5, x1 - 5, hw - 5, Math.max(4, r - 5));
    const lower = loft(F, lowerBot, md.z0, lowerTop, md.z1);
    const cb = md.cabB.map(f => f * bl), ct = md.cabT.map(f => f * bl);
    const cwb = (hw - 5) * md.cabWb, cwt = (hw - 5) * md.cabWt;
    const cab = loft(F, chamferRect(cb[0], cb[1], cwb, cwb * 0.32), md.z1, chamferRect(ct[0], ct[1], cwt, cwt * 0.32), md.z2);
    const wheels = [];
    for (const ax of md.ax) for (const s of [-1, 1]) {
        const x = ax * bl, y = s * (hw - 14);
        const sideN = F.nrm([0, s, 0]);
        wheels.push({ x, y, s, near: dot(sideN, VIEW) > 0.3 });
    }
    return { F, lower, cab, wheels, x0, x1, r, cb, ct, cwb, cwt };
}

/** Projected wheel: hull of inner+outer discs, and the outer disc itself. */
function wheelShapes(F, w, R, tw) {
    const disc = (y, rr) => {
        const pts = [];
        for (let i = 0; i < 28; i++) {
            const t = i / 28 * Math.PI * 2;
            pts.push(F.proj([w.x + rr * Math.cos(t), y, R + rr * Math.sin(t)]));
        }
        return pts;
    };
    const outer = w.y + w.s * tw / 2, inner = w.y - w.s * tw / 2;
    return { tyre: hull(disc(outer, R).concat(disc(inner, R))), face: disc(outer, R), hub: disc(outer + w.s, R * 0.5), arch: disc(w.y + w.s * (tw / 2 - 2), R + 6) };
}

/* ------------------------------- layer svgs -------------------------------- */

function svgOpen(C) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${C}" height="${C}" viewBox="0 0 ${C} ${C}">`;
}

export function carShadow(m, h) {
    const { F, x0, x1, r } = model(m, h);
    const fp = roundRect(x0 - 4, x1 + 4, F.hw + 4, r).map(p => F.proj([p[0], p[1], 0])).map(p => [p[0] + 5, p[1] + 9]);
    return `${svgOpen(F.C)}
    <defs><filter id="b_${m}${h}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter></defs>
    <path d="${toPath(fp)}" fill="#1E1608" opacity="0.38" filter="url(#b_${m}${h})"/>
    </svg>`;
}

export function carUnder(m, h) {
    const { F, wheels } = model(m, h);
    const R = F.md.R, tw = 30;
    let out = '';
    for (const w of wheels) {
        if (w.near) continue;
        const ws = wheelShapes(F, w, R, tw);
        out += `<path d="${toPath(ws.tyre)}" fill="#202024"/>`;
    }
    return `${svgOpen(F.C)}${out}</svg>`;
}

export function carBody(m, h) {
    const { F, lower, cab } = model(m, h);
    let out = '';
    const solid = (s, topShade) => {
        const sil = hull(s.all.map(F.proj));
        out += `<path d="${toPath(sil)}" fill="${OL}" stroke="${OL}" stroke-width="${OLW * 2}" stroke-linejoin="round"/>`;
        for (const f of s.faces) {
            const c = grey(shade(f.nw, 0.68, 0.30));
            out += `<path d="${toPath(f.pts.map(F.proj))}" fill="${c}" stroke="${c}" stroke-width="1.2" stroke-linejoin="round"/>`;
        }
        out += `<path d="${toPath(s.top.pts.map(F.proj))}" fill="${grey(topShade)}" stroke="#8C8C8C" stroke-width="2.5" stroke-linejoin="round"/>`;
    };
    solid(lower, 0.97);
    solid(cab, 1.0);
    return `${svgOpen(F.C)}${out}</svg>`;
}

export function carDetail(m, h) {
    const mm = model(m, h);
    const { F, lower, cab, wheels, x0, x1, r, cb, ct } = mm;
    const md = F.md;
    const id = (n) => `${n}_${m}${h}`;
    const P = (pts) => toPath(pts.map(F.proj));
    let out = `<defs>
      <linearGradient id="${id('glass')}" x1="0" y1="0" x2="0.35" y2="1">
        <stop offset="0" stop-color="#9FD3EE"/><stop offset="0.45" stop-color="#4C7FA3"/><stop offset="1" stop-color="#2A4A66"/>
      </linearGradient>
      <filter id="${id('sb')}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
    </defs>`;

    // --- lower body: rubber skirt band, lights, grille, door lines -------------
    const zs = md.z0 + 13;
    for (const f of lower.faces) {
        const [a, b, c, d] = f.pts;
        const band = [a, b, lerp(b, c, (zs - md.z0) / (md.z1 - md.z0)), lerp(a, d, (zs - md.z0) / (md.z1 - md.z0))];
        out += `<path d="${P(band)}" fill="#3B3B42" stroke="#3B3B42" stroke-width="1"/>`;
    }
    const hwL = F.hw, flat = hwL - r;
    // point on the front (s=+1) / rear (s=-1) face at lateral y, height z
    const endPt = (s, y, z) => {
        const t = (z - md.z0) / (md.z1 - md.z0);
        return [s * (F.bl / 2 - 5 * t), y, z];
    };
    const endVis = (s) => dot(F.nrm([s, 0, 0]), VIEW);
    const quadOnEnd = (s, y0, y1, za, zb) => [endPt(s, y0, za), endPt(s, y1, za), endPt(s, y1, zb), endPt(s, y0, zb)];
    if (endVis(1) > 0.02) {
        const ly = Math.max(14, flat * 0.95), lw = Math.min(30, flat * 0.55);
        out += `<path d="${P(quadOnEnd(1, -flat * 0.45, flat * 0.45, zs + 8, md.z1 - 16))}" fill="#2E2E34" stroke="#55555C" stroke-width="2.5"/>`;
        for (const s of [-1, 1]) {
            out += `<path d="${P(quadOnEnd(1, s * ly, s * (ly - lw), md.z1 - 30, md.z1 - 12))}" fill="#FFF6D2" stroke="#3A3A3A" stroke-width="3" stroke-linejoin="round"/>`;
        }
    }
    if (endVis(-1) > 0.02) {
        const ly = Math.max(14, flat * 0.95), lw = Math.min(28, flat * 0.5);
        for (const s of [-1, 1]) {
            out += `<path d="${P(quadOnEnd(-1, s * ly, s * (ly - lw), md.z1 - 30, md.z1 - 12))}" fill="#E0392E" stroke="#3A3A3A" stroke-width="3" stroke-linejoin="round"/>`;
        }
        out += `<path d="${P(quadOnEnd(-1, -flat * 0.28, flat * 0.28, zs + 6, zs + 24))}" fill="#F4F1E6" stroke="#55555C" stroke-width="2"/>`;
    }
    // side lights + door seams on visible flanks
    for (const s of [-1, 1]) {
        if (dot(F.nrm([0, s, 0]), VIEW) < 0.05) continue;
        const sidePt = (x, z) => { const t = (z - md.z0) / (md.z1 - md.z0); return [x, s * (hwL - 5 * t), z]; };
        const seamX = [...md.pillars.map(f => f * F.bl), cb[1] - 6];
        for (const sx of seamX) {
            out += `<path d="M ${F.proj(sidePt(sx, zs + 2)).map(v => v.toFixed(1)).join(' ')} L ${F.proj(sidePt(sx, md.z1 - 3)).map(v => v.toFixed(1)).join(' ')}" stroke="#4A4A4A" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`;
        }
        const hx = (md.pillars.length ? md.pillars[md.pillars.length - 1] * F.bl : cb[0]) + 14;
        out += `<path d="${P([sidePt(hx, md.z1 - 20), sidePt(hx + 18, md.z1 - 20), sidePt(hx + 18, md.z1 - 14), sidePt(hx, md.z1 - 14)])}" fill="#4A4A4A" opacity="0.75"/>`;
        // headlight/taillight corners visible from the flank
        out += `<path d="${P([sidePt(x1 - r * 0.5, md.z1 - 30), sidePt(x1 - 2, md.z1 - 30), sidePt(x1 - 2, md.z1 - 13), sidePt(x1 - r * 0.5, md.z1 - 13)])}" fill="#FFF6D2" stroke="#3A3A3A" stroke-width="2.5"/>`;
        out += `<path d="${P([sidePt(x0 + 2, md.z1 - 30), sidePt(x0 + r * 0.45, md.z1 - 30), sidePt(x0 + r * 0.45, md.z1 - 13), sidePt(x0 + 2, md.z1 - 13)])}" fill="#E0392E" stroke="#3A3A3A" stroke-width="2.5"/>`;
    }

    // --- near wheels (arch + tyre + hub) ----------------------------------------
    const R = md.R, tw = 30;
    for (const w of wheels) {
        if (!w.near) continue;
        const ws = wheelShapes(F, w, R, tw);
        out += `<path d="${toPath(ws.arch)}" fill="#26262B"/>`;
        out += `<path d="${toPath(ws.tyre)}" fill="#202024"/>`;
        out += `<path d="${toPath(ws.face)}" fill="#2A2A30" stroke="#151518" stroke-width="2"/>`;
        out += `<path d="${toPath(ws.hub)}" fill="#C9CDD4" stroke="#7D828C" stroke-width="2.5"/>`;
    }

    // --- glasshouse: glass panes inset in each visible face; chamfers = pillars --
    // faces: 0 side-, 1 ch, 2 front, 3 ch, 4 side+, 5 ch, 6 rear, 7 ch
    for (const f of cab.faces) {
        if (f.i % 2 === 1) continue;
        const [a, b, c, d] = f.pts;           // a,b bottom; c,d top
        const inset = (pts, mx0, mx1, my0, my1) => {
            const at = (u, v) => lerp(lerp(pts[0], pts[1], u), lerp(pts[3], pts[2], u), v);
            return [at(mx0, my0), at(mx1, my0), at(mx1, my1), at(mx0, my1)];
        };
        const side = f.i === 0 || f.i === 4;
        if (side) {
            // split side glass at the B/C pillars (positions in body-length fractions)
            const xa = a[0], xb = b[0];
            const cuts = md.pillars.map(fx => fx * F.bl).filter(x => x > Math.min(xa, xb) + 20 && x < Math.max(xa, xb) - 20);
            const us = [0, ...cuts.map(x => (x - xa) / (xb - xa)).sort((p, q) => p - q), 1];
            for (let k = 0; k < us.length - 1; k++) {
                const g = 6 / Math.abs(xb - xa);
                const u0 = us[k] + (k === 0 ? 0.04 : g), u1 = us[k + 1] - (k === us.length - 2 ? 0.04 : g);
                out += `<path d="${P(inset(f.pts, u0, u1, 0.12, 0.86))}" fill="url(#${id('glass')})" stroke="#1E2A36" stroke-width="2.5" stroke-linejoin="round"/>`;
            }
        } else {
            out += `<path d="${P(inset(f.pts, 0.06, 0.94, 0.10, 0.88))}" fill="url(#${id('glass')})" stroke="#1E2A36" stroke-width="2.5" stroke-linejoin="round"/>`;
            out += `<path d="${P(inset(f.pts, 0.16, 0.30, 0.22, 0.80))}" fill="#FFFFFF" opacity="0.30"/>`;
        }
    }

    // --- roof: sheen + direction arrow ------------------------------------------
    const roof = cab.top.pts;
    out += `<clipPath id="${id('roof')}"><path d="${P(roof)}"/></clipPath>`;
    const rb = bbox(roof.map(F.proj));
    out += `<g clip-path="url(#${id('roof')})"><ellipse cx="${rb[0] + (rb[2] - rb[0]) * 0.35}" cy="${rb[1] + (rb[3] - rb[1]) * 0.35}" rx="${(rb[2] - rb[0]) * 0.32}" ry="${(rb[3] - rb[1]) * 0.26}" fill="#FFFFFF" opacity="0.45" filter="url(#${id('sb')})"/></g>`;
    out += `<path d="${P(arrowGeom(m, h).map(p => [p[0], p[1], md.z2 + 0.5]))}" fill="#FFFFFF" stroke="#2B2B33" stroke-width="6" stroke-linejoin="round"/>`;
    return `${svgOpen(F.C)}${out}</svg>`;
}

/* ------------------------- geometry helpers (exports) ---------------------- */

/** Car-space ground footprint (centred), for the lot geometry check. */
export function silPoly(m, h) {
    const F = frameOf(m, h);
    const r = Math.min(F.md.rc * 2 * F.hw, F.bl * 0.3);
    return roundRect(-F.bl / 2, F.bl / 2, F.hw, r);
}

/** Roof-arrow polygon in car space (+x = heading), same origin as silPoly. */
export function arrowGeom(m, h) {
    const F = frameOf(m, h);
    const md = F.md;
    const ct = md.cabT.map(f => f * F.bl);
    const cwt = (F.hw - 5) * md.cabWt;
    const roofLen = ct[1] - ct[0], rc = (ct[0] + ct[1]) / 2;
    const L = Math.min(roofLen * 0.82, 150);
    const hw2 = Math.min(cwt * 0.62, L * 0.42), sh = hw2 * 0.42, hLen = Math.min(hw2 * 1.15, L * 0.55);
    const xa = rc - L / 2;
    return [[xa, -sh], [xa + L - hLen, -sh], [xa + L - hLen, -hw2], [xa + L, 0],
        [xa + L - hLen, hw2], [xa + L - hLen, sh], [xa, sh]];
}

export function carGeom(m, h) {
    const { F, lower, cab, x0, x1, r } = model(m, h);
    const face = bbox(roundRect(x0, x1, F.hw, r).map(p => F.proj([p[0], p[1], 0])));
    const faceCar = bbox(silPoly(m, h));
    const drawn = bbox(lower.all.concat(cab.all).map(F.proj).concat(
        roundRect(x0 - 4, x1 + 4, F.hw + 4, r).map(p => F.proj([p[0], p[1], 0])).map(p => [p[0] + 25, p[1] + 29])));
    return { face, faceCar, drawn };
}

/* --------------------------------- exports ---------------------------------- */

export function* carSprites() {
    for (let m = 1; m <= 3; m++) {
        for (const h of HEADINGS) {
            yield [`car_${m}_${h}_shadow`, carShadow(m, h)];
            yield [`car_${m}_${h}_under`, carUnder(m, h)];
            yield [`car_${m}_${h}_body`, carBody(m, h)];
            yield [`car_${m}_${h}_detail`, carDetail(m, h)];
        }
    }
}

/** Self-check: arrow tip must sit on the side the car exits, for every heading. */
export function arrowCheck() {
    const res = [];
    for (let m = 1; m <= 3; m++) {
        for (const h of HEADINGS) {
            const tipCar = arrowGeom(m, h)[3];
            const [tx, ty] = rot2(tipCar, ANG[h] * Math.PI / 180);
            res.push({ m, h, tip: [Math.round(tx), Math.round(ty)], ang: Math.round(ANG[h]) });
        }
    }
    return res;
}
