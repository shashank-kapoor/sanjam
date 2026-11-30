/**
 * Declarative sand-art scenes, one per level. Coordinates are in cells:
 * x in [0,180], y in [0,h] with y=0 at the BOTTOM of the picture.
 * Primitives are painted back-to-front; every cell must end up colored.
 *
 *   layer   fills everything below a smooth boundary
 *           y(x) = base + sum(amp*sin(2*pi*x/wavelength + phase))
 *           NOTE: a layer repaints the whole region under its boundary, so
 *           horizontal bands are emitted top-band-first (descending base).
 *   circle  { cx, cy, r }
 *   ellipse { cx, cy, rx, ry }
 *   polygon { points: [[x,y], ...] }
 *   rect    { x, y, w, h }  (x,y = lower-left corner)
 */

export const PIC_W = 180;

/** Slanted band between two parallel slopes. */
function slantBand(yTopLeft, yTopRight, yBotLeft, yBotRight) {
    return [[0, yBotLeft], [PIC_W, yBotRight], [PIC_W, yTopRight], [0, yTopLeft]];
}

/** Zigzag (chevron) edge points, left -> right. */
function zigzagEdge(yPeak, yBase, period) {
    const pts = [];
    for (let x = 0; x <= PIC_W; x += 2) {
        const t = (x % period) / period;                    // 0..1 sawtooth
        const tri = t < 0.5 ? t * 2 : 2 - t * 2;            // 0..1..0
        pts.push([x, yBase + tri * (yPeak - yBase)]);
    }
    return pts;
}

/** Region below a zigzag edge (closed along the picture bottom). */
function chevronBand(yPeak, yBase, period) {
    const pts = [[0, 0]].concat(zigzagEdge(yPeak, yBase, period));
    pts.push([PIC_W, 0]);
    return pts;
}

/** Strip between two zigzag edges (topPeak/topBase above botPeak/botBase). */
function chevronStrip(topPeak, topBase, botPeak, botBase, period) {
    return zigzagEdge(topPeak, topBase, period).concat(zigzagEdge(botPeak, botBase, period).reverse());
}

/** Heart outline, centered at (cx,cy), `s` = half-height in cells. */
function heart(cx, cy, s) {
    const pts = [];
    for (let i = 0; i < 40; i++) {
        const t = (i / 40) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        pts.push([cx + (hx / 17) * s, cy + (hy / 17) * s]);
    }
    return pts;
}

/** Region left of a soft S-curve between y0 and y1. */
function sCurveLeftRegion(xLeft, xRight, y0, y1, bend) {
    const pts = [[0, y0], [0, y1]];
    for (let y = y1; y >= y0; y -= 2) {
        const t = (y - y0) / (y1 - y0);                     // 0 bottom .. 1 top
        const smooth = t * t * (3 - 2 * t);
        pts.push([xLeft + (xRight - xLeft) * smooth + bend * Math.sin(t * Math.PI), y]);
    }
    return pts;
}

/**
 * A horizontal band split into alternating dome-capped segments.
 * Each segment is a rect [x0,x1]x[yLo,yHi] with a semi-ellipse dome on top.
 * Segments tile [0,W] so the whole band is one colour everywhere below the
 * domes — no cell ever sits on a foreign colour.
 */
function altBand(colorSeq, yLo, yHi, segW, domeH) {
    const prims = [];
    for (let i = 0; i < colorSeq.length; i++) {
        const x0 = i * segW;
        const x1 = Math.min(PIC_W, (i + 1) * segW);
        const pts = [[x0, yLo], [x0, yHi]];
        for (let x = x0; x <= x1; x += 2) {
            const t = (x - x0) / (x1 - x0);
            pts.push([x, yHi + domeH * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))]);
        }
        pts.push([x1, yHi], [x1, yLo]);
        prims.push({ type: 'polygon', color: colorSeq[i], points: pts });
    }
    return prims;
}

export const SCENES = {
    // 1 — First drive: three gently wavy bands. R4 G2 B2 -> 50/25/25.
    1: {
        h: 126,
        primitives: [
            { type: 'layer', color: 'blue', base: 126, waves: [] },
            { type: 'layer', color: 'green', base: 95, waves: [[3, 96, 1.9], [1.2, 40, 0.3]] },
            { type: 'layer', color: 'red', base: 63, waves: [[3.5, 120, 0], [1.5, 46, 0.7]] },
        ],
    },

    // 2 — The blue trap: R/Y/B wavy bands that never cross. R1 Y2 B2 -> 20/40/40.
    2: {
        h: 125,
        primitives: [
            { type: 'layer', color: 'blue', base: 125, waves: [] },
            { type: 'layer', color: 'yellow', base: 75, waves: [[3, 110, 2.2], [1.4, 50, 0.9]] },
            { type: 'layer', color: 'red', base: 25, waves: [[2.5, 130, 0.4]] },
        ],
    },

    // 3 — Bus lane: orange dunes, green, then yellow-left / purple-right S-split, blue top.
    // O6 G2 Y1 P1 B2 -> 50/17/8/8/17
    3: {
        h: 132,
        primitives: [
            { type: 'layer', color: 'blue', base: 132, waves: [] },
            { type: 'layer', color: 'purple', base: 110, waves: [[3, 100, 1.1]] },
            { type: 'layer', color: 'green', base: 88, waves: [[4, 84, 2.6], [1.5, 34, 0.2]] },
            { type: 'polygon', color: 'yellow', points: sCurveLeftRegion(46, 96, 86, 112, -14) },
            { type: 'layer', color: 'orange', base: 66, waves: [[7, 62, 0.3], [2.5, 26, 1.6]] },
        ],
    },

    // 4 — Buried blue: red base, a band of alternating green/purple domed
    // mounds, a band of alternating purple/yellow domed mounds, blue top.
    // R2 G1 P2 Y1 B2. Column stacks are always R -> (G|P) -> (P|Y) -> B.
    4: {
        h: 130,
        primitives: [
            { type: 'layer', color: 'blue', base: 130, waves: [] },
            ...altBand(['purple', 'yellow', 'purple', 'yellow', 'purple'], 62, 95, 36, 10),
            ...altBand(['green', 'purple', 'green', 'purple', 'green'], 31, 62, 36, 8),
            { type: 'layer', color: 'red', base: 31, waves: [[3, 110, 0.5]] },
        ],
    },

    // 5 — Three on the road: steep slanted bands. R3 G2 B2 -> 43/29/28.
    5: {
        h: 126,
        primitives: [
            { type: 'layer', color: 'blue', base: 126, waves: [] },
            { type: 'polygon', color: 'green', points: slantBand(108, 72, 74, 38) },
            { type: 'polygon', color: 'red', points: slantBand(74, 38, 0, 0) },
        ],
    },

    // 6 — Corner squeeze: chevron layers. R3 Y3 B2 P4 -> 25/25/17/33.
    6: {
        h: 130,
        primitives: [
            { type: 'layer', color: 'purple', base: 130, waves: [] },
            { type: 'polygon', color: 'blue', points: chevronStrip(96, 78, 70, 52, 60) },
            { type: 'polygon', color: 'yellow', points: chevronStrip(70, 52, 38, 20, 60) },
            { type: 'polygon', color: 'red', points: chevronBand(38, 20, 60) },
        ],
    },

    // 7 — Heart: green rolling hills, pink sky, one white heart. G6 P16 W1 -> 26/70/4.
    7: {
        h: 130,
        primitives: [
            { type: 'layer', color: 'pink', base: 130, waves: [] },
            { type: 'polygon', color: 'white', points: heart(90, 86, 21) },
            { type: 'layer', color: 'green', base: 34, waves: [[8, 88, 0.3], [4, 38, 1.4]] },
        ],
    },

    // 8 — Sailboat: blue wavy sea, orange sunset sky, white boat, yellow sun.
    // B8 O5 W4 Y1 -> 44/28/22/6
    8: {
        h: 130,
        primitives: [
            { type: 'layer', color: 'orange', base: 130, waves: [] },
            { type: 'layer', color: 'blue', base: 57, waves: [[4, 46, 0.6], [2, 21, 1.8]] },
            // hull
            { type: 'polygon', color: 'white', points: [[40, 60], [142, 60], [126, 42], [56, 42]] },
            // mast, mainsail + jib
            { type: 'rect', color: 'white', x: 89, y: 60, w: 4, h: 62 },
            { type: 'polygon', color: 'white', points: [[88, 62], [88, 124], [42, 64]] },
            { type: 'polygon', color: 'white', points: [[96, 62], [96, 112], [142, 64]] },
            // sun
            { type: 'circle', color: 'yellow', cx: 148, cy: 106, r: 20 },
        ],
    },

    // 9 — Flower: green ground + stem + leaves, pink sky, yellow flower head.
    // G9 P14 Y5 -> 32/50/18
    9: {
        h: 135,
        primitives: [
            { type: 'layer', color: 'pink', base: 135, waves: [] },
            { type: 'layer', color: 'green', base: 43, waves: [[6, 72, 0.9], [2.5, 30, 2.1]] },
            // stem + two leaves
            { type: 'rect', color: 'green', x: 87, y: 43, w: 6, h: 52 },
            { type: 'ellipse', color: 'green', cx: 76, cy: 60, rx: 13, ry: 6 },
            { type: 'ellipse', color: 'green', cx: 104, cy: 72, rx: 13, ry: 6 },
            // petals
            { type: 'circle', color: 'yellow', cx: 90, cy: 118, r: 11 },
            { type: 'circle', color: 'yellow', cx: 73, cy: 110, r: 11 },
            { type: 'circle', color: 'yellow', cx: 107, cy: 110, r: 11 },
            { type: 'circle', color: 'yellow', cx: 65, cy: 95, r: 11 },
            { type: 'circle', color: 'yellow', cx: 115, cy: 95, r: 11 },
            { type: 'circle', color: 'yellow', cx: 76, cy: 79, r: 11 },
            { type: 'circle', color: 'yellow', cx: 104, cy: 79, r: 11 },
            // head
            { type: 'circle', color: 'yellow', cx: 90, cy: 97, r: 17 },
        ],
    },

    // 10 — House: green lawn, blue sky edges, big white house, orange roof+door,
    //      yellow windows + sun. G5 B4 W12 O10 Y2 -> 15/12/36/30/6.
    10: {
        h: 140,
        primitives: [
            { type: 'layer', color: 'blue', base: 140, waves: [] },
            { type: 'layer', color: 'green', base: 21, waves: [[4, 80, 0.5]] },
            // house body (extends below the lawn line so no sky shows underneath)
            { type: 'rect', color: 'white', x: 36, y: 8, w: 108, h: 96 },
            // roof + garage + door
            { type: 'polygon', color: 'orange', points: [[24, 102], [156, 102], [90, 134]] },
            { type: 'rect', color: 'orange', x: 78, y: 8, w: 24, h: 50 },
            { type: 'rect', color: 'orange', x: 148, y: 8, w: 24, h: 44 },
            { type: 'polygon', color: 'orange', points: [[144, 52], [176, 52], [160, 66]] },
            // windows + sun
            { type: 'rect', color: 'yellow', x: 48, y: 62, w: 18, h: 18 },
            { type: 'rect', color: 'yellow', x: 114, y: 62, w: 18, h: 18 },
            { type: 'rect', color: 'yellow', x: 48, y: 84, w: 18, h: 14 },
            { type: 'rect', color: 'yellow', x: 114, y: 84, w: 18, h: 14 },
            { type: 'circle', color: 'yellow', cx: 162, cy: 118, r: 11 },
        ],
    },
};
