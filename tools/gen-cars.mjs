// 2.5D moulded toy cars — one sprite set per heading.
// Car space: forward = +x, lateral = +y (SVG y-down). Canvas y-down so the
// extruded side wall falls toward screen bottom for every heading.
// Layers per model+heading: shadow, under (wheels), body (greyscale -> tinted),
// detail (glass/lights/sheen/arrow — untinted).

export const CAR_CELL = 256;          // generator px per grid cell
export const CANVAS = { 1: 500, 2: 660, 3: 820 };
export const HEADINGS = ['r', 'u', 'd', 'ur', 'dr', 'ul', 'dl', 'l'];

/** SVG rotation (deg) that points car-space +x along the heading. */
const ANG = { r: 0, ur: -45, dr: 45, u: -90, d: 90, ul: -135, dl: 135, l: 180 };
export const DIR_HEADING = {
    right: 'r', up: 'u', down: 'd', left: 'l',
    'up-right': 'ur', 'down-right': 'dr', 'up-left': 'ul', 'down-left': 'dl',
};

const BODY_W = 196;            // ~76% of a cell
const BODY_W_D = 128;          // 0.50 cell — diagonals may kiss notch-cell
                             // neighbours; draw order resolves the small overlaps
const WALL = 34;               // ~13% extrusion down-screen
const SHORTEN_D = 12;          // extra per-end length inset on diagonals
const OL = '#3C3C3C';          // greyscale outline (tints to darkened body hue)
const OLW = 6.5;

const M = {
    // bl = footprint length (cells*256 - 2*~7% inset)
    // noseFrac = hood length, noseW = nose width vs body, tailR/bodyR = corner radii
    1: { bl: 1 * CAR_CELL - 36, noseFrac: 0.17, noseW: 0.90, bodyR: 0.42, tailR: 0.70 },
    2: { bl: 2 * CAR_CELL - 36, noseFrac: 0.13, noseW: 0.88, bodyR: 0.36, tailR: 0.55 },
    3: { bl: 3 * CAR_CELL - 36, noseFrac: 0.10, noseW: 0.92, bodyR: 0.36, tailR: 0.55 },
};

// glass/roof layout in car-space x-ranges for a body of length bl
// (x0=tail, +x=nose; wsy/rry = glass half-width as a fraction of hh)
function glassOf(m, bl) {
    const hw = bl / 2, xE = hw - bl * M[m].noseFrac;
    if (m === 1) {
        // small car: windshield only, straddling the hood step; the roof
        // behind it is all arrow
        const d = Math.min(0.14 * bl, 34);
        const ws = [xE - 0.55 * d, xE + 0.45 * d];
        return { ws, rr: null, roof: [-hw + Math.max(12, 0.05 * bl), ws[0] - 5], wsy: 0.64, rry: 0 };
    }
    const dws = Math.min(0.10 * bl, 50), drr = Math.min(0.10 * bl, 44);
    const ws = [xE - 9 - dws, xE - 9];
    const t = Math.max(14, 0.05 * bl);
    const rr = [-hw + t, -hw + t + drr];
    return { ws, rr, roof: [rr[1] + 6, ws[0] - 6], wsy: 0.64, rry: 0.56 };
}

/* ------------------------------ polygon helpers ----------------------------- */

function rot(p, rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}
const tr = (p, dx, dy) => [p[0] + dx, p[1] + dy];
const toPath = (pts) => `M ${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L ')} Z`;

/** Replace each sharp vertex with a quadratic-rounded corner (radius r per vertex). */
function roundify(V, seg = 9) {
    const pts = [];
    const n = V.length;
    for (let i = 0; i < n; i++) {
        const { p, r } = V[i];
        if (!r) { pts.push(p); continue; }
        const prev = V[(i - 1 + n) % n].p, next = V[(i + 1) % n].p;
        const d1 = Math.hypot(prev[0] - p[0], prev[1] - p[1]);
        const d2 = Math.hypot(next[0] - p[0], next[1] - p[1]);
        const rr = Math.min(r, d1 * 0.49, d2 * 0.49);
        const u1 = [(prev[0] - p[0]) / d1, (prev[1] - p[1]) / d1];
        const u2 = [(next[0] - p[0]) / d2, (next[1] - p[1]) / d2];
        const a = [p[0] + u1[0] * rr, p[1] + u1[1] * rr];
        const b = [p[0] + u2[0] * rr, p[1] + u2[1] * rr];
        pts.push(a);
        for (let s = 1; s < seg; s++) {
            const t = s / seg, q = (1 - t) * (1 - t), w = 2 * (1 - t) * t;
            pts.push([q * a[0] + w * p[0] + t * t * b[0], q * a[1] + w * p[1] + t * t * b[1]]);
        }
        pts.push(b);
    }
    return pts;
}

/**
 * Top-view silhouette in car space, symmetric about the long axis:
 * rounded-rectangle body, gently rounded tail, a narrower well-rounded nose.
 */
function silhouette(m, hh, shorten = 0) {
    const { bl: bl0, noseFrac, noseW, bodyR, tailR } = M[m];
    const bl = bl0 - 2 * shorten;
    const hw = bl / 2;
    const nL = bl * noseFrac;
    const nh = hh * noseW;
    const xE = hw - nL;                       // body's right edge (before the nose)
    const rb = hh * bodyR;                    // ~18% of body width
    const rt = Math.min(hh * tailR, bl * 0.12);
    const rn = Math.min(nh * 0.92, nL * 1.4); // nose well-rounded
    const f = Math.min(12, nL * 0.4);         // hood step fillet
    return roundify([
        { p: [-hw, -hh], r: rt },              // rear-top (tail corner)
        { p: [xE, -hh], r: rb },               // body front-top
        { p: [xE, -nh], r: f },                // hood step, top
        { p: [hw, -nh], r: rn },               // nose top-right
        { p: [hw, nh], r: rn },                // nose bottom-right
        { p: [xE, nh], r: f },                 // hood step, bottom
        { p: [xE, hh], r: rb },                // body front-bottom
        { p: [-hw, hh], r: rt },               // rear-bottom (tail corner)
    ]);
}

/** Max boundary y at x (bottom hull of a convex-ish polygon). */
function hullY(pts, x) {
    let best = -1e9;
    for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
        if ((x1 <= x && x2 >= x) || (x2 <= x && x1 >= x)) {
            const t = x2 === x1 ? 0 : (x - x1) / (x2 - x1);
            best = Math.max(best, y1 + t * (y2 - y1));
        }
    }
    return best;
}
const bbox = (pts) => pts.reduce((b, p) => [
    Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1]),
], [1e9, 1e9, -1e9, -1e9]);

function roundRectPts(x0, y0, w, h, r) {
    const p = [];
    const c = Math.min(r, w / 2, h / 2);
    const cx = x0 + w / 2, cy = y0 + h / 2, hw = w / 2, hh = h / 2;
    const V = [
        { p: [cx + hw, cy - hh], r: c }, { p: [cx + hw, cy + hh], r: c },
        { p: [cx - hw, cy + hh], r: c }, { p: [cx - hw, cy - hh], r: c },
    ];
    return roundify(V, 5);
}
const rotAll = (pts, a, cx, cy) => pts.map(p => tr(rot(p, a), cx, cy));
const isDiag = (h) => h.length === 2;

/* ------------------------------- layer builders ----------------------------- */

/** All geometry for one model+heading in canvas coords (canvas CxC, centroid centred). */
function frame(m, h) {
    const C = CANVAS[m];
    const a = ANG[h] * Math.PI / 180;
    const hh = (isDiag(h) ? BODY_W_D : BODY_W) / 2;
    const shorten = isDiag(h) ? SHORTEN_D : 0;
    const P0 = silhouette(m, hh, shorten);
    // Anchor = the silhouette's BBOX centre (= centre of the occupied cells,
    // since insets are symmetric). A vertex-mean centroid is skewed toward
    // the vertex-dense nose and would shove the body off its cells.
    const bb = bbox(P0);
    const cen = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const cx = C / 2 - rot(cen, a)[0], cy = C / 2 - rot(cen, a)[1];
    const P = rotAll(P0, a, cx, cy);           // top face
    const Pw = P.map(p => tr(p, 0, WALL));     // wall silhouette (extruded down)
    return { C, a, cx, cy, P, Pw, hh, bl: M[m].bl - 2 * shorten };
}

function svgOpen(C) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${C}" height="${C}" viewBox="0 0 ${C} ${C}">`;
}

export function carShadow(m, h) {
    const { C, Pw } = frame(m, h);
    return `${svgOpen(C)}
    <defs><filter id="b_${m}${h}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11"/></filter></defs>
    <path d="${toPath(Pw.map(p => tr(p, 6, 8)))}" fill="#1E1608" opacity="0.34" filter="url(#b_${m}${h})"/>
    </svg>`;
}

export function carUnder(m, h) {
    const { C, a, cx, cy, Pw, hh, bl } = frame(m, h);
    const axF = 0.30 * bl, axR = -0.33 * bl;
    // wheel positions in car space -> screen, extruded with the wall
    const wheels = [[axF, hh * 0.92], [axF, -hh * 0.92], [axR, hh * 0.92], [axR, -hh * 0.92]]
        .map(p => rot(p, a)).map(p => tr(p, cx, cy + WALL));
    wheels.sort((p, q) => q[1] - p[1]);
    const [b0, , b2] = bbox(Pw);
    const ww = Math.max(34, hh * 0.30 * 2), wh = Math.max(22, hh * 0.16 * 2);
    let out = '';
    for (const [wx] of wheels.slice(0, 2)) {
        const x = Math.max(b0 + ww * 0.7, Math.min(b2 - ww * 0.7, wx));
        const y = hullY(Pw, x) - wh * 0.3;
        out += `<rect x="${x - ww / 2}" y="${y - wh / 2}" width="${ww}" height="${wh}" rx="${wh * 0.45}" fill="#232326"/>`;
    }
    return `${svgOpen(C)}${out}</svg>`;
}

export function carBody(m, h) {
    const { C, P, Pw } = frame(m, h);
    const [x0, y0, x1, y1] = bbox(P);
    const id = (n) => `${n}_${m}${h}`;
    return `${svgOpen(C)}
    <defs>
      <linearGradient id="${id('top')}" x1="0" y1="${y0}" x2="0" y2="${y1}" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#FFFFFF"/><stop offset="0.62" stop-color="#EFEFEF"/><stop offset="1" stop-color="#D4D4D4"/>
      </linearGradient>
      <linearGradient id="${id('wall')}" x1="0" y1="${y1}" x2="0" y2="${y1 + WALL}" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#9A9A9A"/><stop offset="1" stop-color="#6E6E6E"/>
      </linearGradient>
    </defs>
    <path d="${toPath(Pw)}" fill="url(#${id('wall')})" stroke="${OL}" stroke-width="${OLW}" stroke-linejoin="round"/>
    <path d="${toPath(P)}" fill="url(#${id('top')})" stroke="${OL}" stroke-width="${OLW}" stroke-linejoin="round"/>
    </svg>`;
}

export function carDetail(m, h) {
    const { C, a, cx, cy, P, Pw, hh, bl } = frame(m, h);
    const g = glassOf(m, bl);
    const put = (pts) => toPath(rotAll(pts, a, cx, cy));
    const id = (n) => `${n}_${m}${h}`;
    const winG = `url(#${id('win')})`;
    let out = `<defs>
      <linearGradient id="${id('win')}" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stop-color="#24374A"/><stop offset="1" stop-color="#455F74"/>
      </linearGradient>
      <linearGradient id="${id('rim')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.35" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="1" stop-color="#FFFFFF" stop-opacity="0.55"/>
      </linearGradient>
      <clipPath id="${id('sil')}"><path d="${toPath(P)}"/></clipPath>
      <filter id="${id('sb')}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="17"/></filter>
    </defs>`;

    const wsy = g.wsy * hh;
    // windshield (+ rear glass on len 2/3) — rounded rects in car space
    out += `<path d="${put(roundRectPts(g.ws[0], -wsy, g.ws[1] - g.ws[0], wsy * 2, wsy * 0.22))}" fill="${winG}"/>`;
    if (g.rr) {
        const rry = g.rry * hh;
        out += `<path d="${put(roundRectPts(g.rr[0], -rry, g.rr[1] - g.rr[0], rry * 2, rry * 0.22))}" fill="${winG}"/>`;
    }
    // glass streak on the windshield
    out += `<path d="${put(roundRectPts(g.ws[0] + 7, -wsy + 7, 10, wsy * 2 - 14, 5))}" fill="#FFFFFF" opacity="0.28"/>`;

    // headlights on the nose front + tail lights on the rear edge (car space)
    for (const s of [-1, 1]) {
        out += `<path d="${put(roundRectPts(bl / 2 - 20, s * 0.55 * hh - 8, 18, 16, 7))}" fill="#FFF3CF" stroke="#3C3C3C" stroke-width="4"/>`;
        out += `<path d="${put(roundRectPts(-bl / 2 + 5, s * 0.60 * hh - 8, 15, 16, 7))}" fill="#D33A2E" stroke="#3C3C3C" stroke-width="4"/>`;
    }

    // roof arrow
    out += `<path d="${put(arrowGeom(m, h))}" fill="#FFFFFF" stroke="#2B2B33" stroke-width="7" stroke-linejoin="round"/>`;

    // side-wall window strip + door line (side-on headings only; seam is horizontal)
    if (h === 'r' || h === 'l') {
        const seam = bbox(P)[3];
        const e0 = rotAll([[-bl * 0.34, 0]], a, cx, cy)[0][0];
        const e1 = rotAll([[bl * 0.34, 0]], a, cx, cy)[0][0];
        const sx = Math.min(e0, e1), sw = Math.abs(e1 - e0);
        const sy = seam + 5, sh2 = WALL - 14;
        out += `<clipPath id="${id('wband')}"><path d="${toPath(Pw)} ${toPath(P)}" clip-rule="evenodd"/></clipPath>`;
        out += `<g clip-path="url(#${id('wband')})">
            <rect x="${sx}" y="${sy}" width="${sw}" height="${sh2}" rx="9" fill="#1F2830" opacity="0.9"/>
            <rect x="${sx + sw * 0.52}" y="${sy + 2}" width="4" height="${sh2 - 4}" fill="#1F2830" opacity="0.9"/>
        </g>`;
    }

    // specular sheen: soft blob over the upper-left of the silhouette, clipped to it
    const [px0, py0, px1, py1] = bbox(P);
    const ex = (px1 - px0) / 2, ey = (py1 - py0) / 2;
    out += `<g clip-path="url(#${id('sil')})">
        <ellipse cx="${px0 + ex * 0.72}" cy="${py0 + ey * 0.55}" rx="${ex * 0.42}" ry="${ey * 0.30}"
            fill="#FFFFFF" opacity="0.42" filter="url(#${id('sb')})"/>
    </g>`;

    // rim light along the lower silhouette edge (top/wall seam)
    out += `<path d="${toPath(P)}" fill="none" stroke="url(#${id('rim')})" stroke-width="4.5" stroke-linejoin="round"/>`;
    return `${svgOpen(C)}${out}</svg>`;
}

/**
 * Opaque-pixel bounds (canvas px) per sprite set, for the geometry check:
 * face = the top-face silhouette; drawn = everything rendered (incl. wall,
 * contact shadow blur, wheels).
 */
/** Car-space silhouette polygon (centred at bbox centre), for true-shape SAT. */
export function silPoly(m, h) {
    const hh = (isDiag(h) ? BODY_W_D : BODY_W) / 2;
    const P0 = silhouette(m, hh, isDiag(h) ? SHORTEN_D : 0);
    const bb = bbox(P0);
    const cen = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    return P0.map(p => [p[0] - cen[0], p[1] - cen[1]]);
}

/** Roof-arrow polygon in car space (+x = heading), same origin as silPoly. */
export function arrowGeom(m, h) {
    const hh = (isDiag(h) ? BODY_W_D : BODY_W) / 2;
    const bl = M[m].bl - 2 * (isDiag(h) ? SHORTEN_D : 0);
    const g = glassOf(m, bl);
    const roofLen = g.roof[1] - g.roof[0], rc = (g.roof[0] + g.roof[1]) / 2;
    const L = (m === 1 ? 0.9 : 0.55) * roofLen;
    const hw2 = hh * 0.5, sh = hw2 * 0.45, hLen = Math.min(hw2 * 1.8, L * 0.5);
    const x0 = rc - L / 2;
    return [[x0, -sh], [x0 + L - hLen, -sh], [x0 + L - hLen, -hw2], [x0 + L, 0],
            [x0 + L - hLen, hw2], [x0 + L - hLen, sh], [x0, sh]];
}

export function carGeom(m, h) {
    const { C, a, cx, cy, P, Pw, hh, bl } = frame(m, h);
    const face = bbox(P);            // canvas-space AABB (not for the SAT check)
    const faceCar = bbox(silhouette(m, hh, isDiag(h) ? SHORTEN_D : 0)); // car-space bounds
    const wallB = bbox(Pw);
    const shadowB = expand(bbox(Pw.map(p => tr(p, 6, 8))), 16); // ~1.5σ visible tail
    // wheel bounds: deepest two wheels, same math as carUnder
    const axF = 0.30 * bl, axR = -0.33 * bl;
    const wheels = [[axF, hh * 0.92], [axF, -hh * 0.92], [axR, hh * 0.92], [axR, -hh * 0.92]]
        .map(p => rot(p, a)).map(p => tr(p, cx, cy + WALL));
    wheels.sort((p, q) => q[1] - p[1]);
    const [, , b2] = wallB;
    const ww = Math.max(34, hh * 0.30 * 2), wh = Math.max(22, hh * 0.16 * 2);
    let wheelB = [1e9, 1e9, -1e9, -1e9];
    for (const [wx] of wheels.slice(0, 2)) {
        const x = Math.max(wallB[0] + ww * 0.7, Math.min(b2 - ww * 0.7, wx));
        const y = hullY(Pw, x) - wh * 0.3;
        wheelB = union(wheelB, [x - ww / 2, y - wh / 2, x + ww / 2, y + wh / 2]);
    }
    return { face, faceCar, drawn: union(union(union(bbox(P), wallB), shadowB), wheelB) };
}
const expand = (b, e) => [b[0] - e, b[1] - e, b[2] + e, b[3] + e];
const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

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
            const tipCar = arrowGeom(m, h)[3];                  // arrow tip in car space (+x)
            const rad = ANG[h] * Math.PI / 180;
            const [tx, ty] = rot(tipCar, rad);                  // screen vector
            res.push({ m, h, tip: [Math.round(tx), Math.round(ty)], ang: Math.round(ANG[h]) });
        }
    }
    return res;
}
