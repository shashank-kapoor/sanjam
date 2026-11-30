// Shared rasterizer + primitive helpers for generated sand art.
// Coordinates in cells: x in [0,180], y in [0,h], y=0 at the BOTTOM.
// Primitives paint back-to-front; every cell must end up coloured.

export const PIC_W = 180;

export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const LETTER = {
    red: 'R', orange: 'O', yellow: 'Y', green: 'G',
    blue: 'B', purple: 'P', pink: 'N', white: 'W',
};

function boundaryAt(layer, x) {
    let y = layer.base;
    for (const [amp, wl, phase] of layer.waves) {
        y += amp * Math.sin((2 * Math.PI * x) / wl + phase);
    }
    return y;
}

function inPolygon(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

/** Rasterise a scene {h, primitives} into grid[y][x] of colour names (y=0 bottom). */
export function rasterize(scene, w = PIC_W) {
    const H = scene.h;
    const grid = Array.from({ length: H }, () => new Array(w).fill(null));
    for (const p of scene.primitives) {
        for (let y = 0; y < H; y++) {
            const cy = y + 0.5;
            for (let x = 0; x < w; x++) {
                const cx = x + 0.5;
                let hit = false;
                switch (p.type) {
                    case 'layer': hit = cy <= boundaryAt(p, cx); break;
                    case 'rect': hit = cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h; break;
                    case 'circle': hit = (cx - p.cx) ** 2 + (cy - p.cy) ** 2 <= p.r * p.r; break;
                    case 'ellipse': hit = ((cx - p.cx) / p.rx) ** 2 + ((cy - p.cy) / p.ry) ** 2 <= 1; break;
                    case 'polygon': hit = inPolygon(cx, cy, p.points); break;
                    // arc/ring band: distance in [rI, rO] and angle in [a0, a1] (radians, 0 = +x, ccw)
                    case 'arc': {
                        const d = Math.hypot(cx - p.cx, cy - p.cy);
                        if (d < p.rI || d > p.rO) break;
                        let a = Math.atan2(cy - p.cy, cx - p.cx);
                        const a0 = p.a0 ?? -Math.PI, a1 = p.a1 ?? Math.PI;
                        if (a < a0 || a > a1) break;
                        hit = true;
                        break;
                    }
                    default: throw new Error(`unknown primitive ${p.type}`);
                }
                if (hit) grid[y][x] = p.color;
            }
        }
    }
    return grid;
}

/** Nearest-texel resample of a grid (y=0 bottom) to W×H. */
export function resampleGrid(grid, W, H) {
    const h0 = grid.length, w0 = grid[0].length;
    const out = Array.from({ length: H }, () => new Array(W));
    for (let y = 0; y < H; y++) {
        const sy = Math.min(h0 - 1, Math.floor((y / H) * h0));
        for (let x = 0; x < W; x++) {
            out[y][x] = grid[sy][Math.min(w0 - 1, Math.floor((x / W) * w0))];
        }
    }
    return out;
}

/** Count 4-connected same-colour regions in a grid (y=0 bottom). */
export function countRegions(grid) {
    const H = grid.length, W = grid[0].length;
    const seen = new Uint8Array(W * H);
    let regions = 0;
    const stack = [];
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            if (seen[i]) continue;
            regions++;
            seen[i] = 1;
            stack.push(x, y);
            const col = grid[y][x];
            while (stack.length) {
                const cy = stack.pop(), cx = stack.pop();
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const ni = ny * W + nx;
                    if (!seen[ni] && grid[ny][nx] === col) {
                        seen[ni] = 1;
                        stack.push(nx, ny);
                    }
                }
            }
        }
    }
    return regions;
}

// ---- shape helpers --------------------------------------------------------

/** Slanted band between two parallel slopes. */
export function slantBand(yTopLeft, yTopRight, yBotLeft, yBotRight) {
    return [[0, yBotLeft], [PIC_W, yBotRight], [PIC_W, yTopRight], [0, yTopLeft]];
}

/** Zigzag (chevron) edge points, left -> right. */
export function zigzagEdge(yPeak, yBase, period) {
    const pts = [];
    for (let x = 0; x <= PIC_W; x += 2) {
        const t = (x % period) / period;
        const tri = t < 0.5 ? t * 2 : 2 - t * 2;
        pts.push([x, yBase + tri * (yPeak - yBase)]);
    }
    return pts;
}

/** Region below a zigzag edge (closed along the picture bottom). */
export function chevronBand(yPeak, yBase, period) {
    const pts = [[0, 0]].concat(zigzagEdge(yPeak, yBase, period));
    pts.push([PIC_W, 0]);
    return pts;
}

/** Strip between two zigzag edges. */
export function chevronStrip(topPeak, topBase, botPeak, botBase, period) {
    return zigzagEdge(topPeak, topBase, period).concat(zigzagEdge(botPeak, botBase, period).reverse());
}

/** Heart outline, centred at (cx,cy), s = half-height in cells. */
export function heart(cx, cy, s) {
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
export function sCurveLeftRegion(xLeft, xRight, y0, y1, bend) {
    const pts = [[0, y0], [0, y1]];
    for (let y = y1; y >= y0; y -= 2) {
        const t = (y - y0) / (y1 - y0);
        const smooth = t * t * (3 - 2 * t);
        pts.push([xLeft + (xRight - xLeft) * smooth + bend * Math.sin(t * Math.PI), y]);
    }
    return pts;
}

/** Horizontal band of alternating dome-capped segments tiling [0, PIC_W]. */
export function altBand(colorSeq, yLo, yHi, segW, domeH) {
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

/** A simple triangle. */
export function tri(x0, y0, x1, y1, x2, y2) {
    return [[x0, y0], [x1, y1], [x2, y2]];
}
