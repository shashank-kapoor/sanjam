/**
 * Rasterises the declarative scenes in ./scenes.mjs into the `picture`
 * field of each assets/resources/levels/level_NN.json, leaving every other
 * field untouched. Also writes a PNG preview per level to /tmp/pj/art/.
 *
 *   node tools/gen-pictures.mjs        (npm run gen:pictures)
 *
 * No dependencies. Palette hexes are parsed out of assets/core/config.ts
 * so the previews always match the game's colors.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIC_W, SCENES } from './scenes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS_DIR = join(ROOT, 'assets', 'resources', 'levels');
const ART_DIR = '/tmp/pj/art';
const PX = 4; // preview pixels per grain

// ---- palette hexes straight from the core config ------------------------
const cfgSrc = readFileSync(join(ROOT, 'assets', 'core', 'config.ts'), 'utf8');
const COLOR_HEX = {};
for (const m of cfgSrc.matchAll(/(\w+):\s*'(#[0-9A-Fa-f]{6})'/g)) {
    COLOR_HEX[m[1]] = m[2];
}

// Palette letters must be unique per level; keep them mnemonic.
const LETTER = {
    red: 'R', orange: 'O', yellow: 'Y', green: 'G',
    blue: 'B', purple: 'P', pink: 'N', white: 'W',
};

// ---- primitives ---------------------------------------------------------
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

/**
 * Rasterise a scene into a grid[y][x] of color names (y = 0 at the bottom).
 * Primitives are applied in order; later ones paint over earlier ones.
 */
function rasterize(scene) {
    const H = scene.h;
    const grid = Array.from({ length: H }, () => new Array(PIC_W).fill(null));
    for (const p of scene.primitives) {
        for (let y = 0; y < H; y++) {
            const cy = y + 0.5;
            for (let x = 0; x < PIC_W; x++) {
                const cx = x + 0.5;
                let hit = false;
                switch (p.type) {
                    case 'layer': hit = cy <= boundaryAt(p, cx); break;
                    case 'rect': hit = cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h; break;
                    case 'circle': hit = (cx - p.cx) ** 2 + (cy - p.cy) ** 2 <= p.r * p.r; break;
                    case 'ellipse': hit = ((cx - p.cx) / p.rx) ** 2 + ((cy - p.cy) / p.ry) ** 2 <= 1; break;
                    case 'polygon': hit = inPolygon(cx, cy, p.points); break;
                    default: throw new Error(`unknown primitive ${p.type}`);
                }
                if (hit) grid[y][x] = p.color;
            }
        }
    }
    return grid;
}

// ---- preview ------------------------------------------------------------
function hexRGB(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function writePreview(levelId, grid, counts) {
    const H = grid.length;
    const w = PIC_W * PX;
    const h = H * PX;
    const buf = Buffer.alloc(w * h * 3 + 32);
    let off = buf.write(`P6\n${w} ${h}\n255\n`, 'ascii');
    for (let py = 0; py < h; py++) {
        const gy = H - 1 - Math.floor(py / PX); // top row of image = top of picture
        for (let px = 0; px < w; px++) {
            const gx = Math.floor(px / PX);
            const [r, g, b] = hexRGB(COLOR_HEX[grid[gy][gx]] ?? '#ff00ff');
            buf[off++] = r; buf[off++] = g; buf[off++] = b;
        }
    }
    const ppm = join(ART_DIR, `level_${String(levelId).padStart(3, '0')}.ppm`);
    const png = ppm.replace(/\.ppm$/, '.png');
    writeFileSync(ppm, buf.subarray(0, off));
    execFileSync('sips', ['-s', 'format', 'png', ppm, '--out', png], { stdio: 'pipe' });
}

// ---- capacity check (mirrors assignCapacities) ---------------------------
function capacities(level, counts) {
    const caps = new Array(level.cars.length).fill(0);
    const byColor = new Map();
    level.cars.forEach((car, i) => {
        const list = byColor.get(car.color) ?? [];
        list.push(i);
        byColor.set(car.color, list);
    });
    for (const [color, ids] of byColor) {
        const grains = counts.get(color) ?? 0;
        const lenSum = ids.reduce((s, i) => s + level.cars[i].len, 0);
        const unit = lenSum > 0 ? Math.floor(grains / lenSum) : 0;
        let remainder = grains - unit * lenSum;
        for (const i of ids) caps[i] = level.cars[i].len * unit;
        if (remainder > 0) {
            let best = ids[0];
            for (const i of ids) if (level.cars[i].len > level.cars[best].len) best = i;
            caps[best] += remainder;
        }
    }
    return caps;
}

// ---- main ---------------------------------------------------------------
mkdirSync(ART_DIR, { recursive: true });
const files = [...Array(10)].map((_, i) => `level_${String(i + 1).padStart(3, '0')}.json`);
let failed = false;

for (const file of files) {
    const path = join(LEVELS_DIR, file);
    const level = JSON.parse(readFileSync(path, 'utf8'));
    const scene = SCENES[level.id];
    if (!scene) { console.error(`no scene for level ${level.id}`); failed = true; continue; }
    if (scene.h < 120 || scene.h > 150) {
        console.error(`level ${level.id}: scene height ${scene.h} outside 120..150`);
        failed = true; continue;
    }

    const grid = rasterize(scene);
    const counts = new Map();
    for (const row of grid) for (const c of row) {
        if (!c) { console.error(`level ${level.id}: uncovered cell`); failed = true; break; }
        counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    if (failed) continue;
    const carColors = new Set(level.cars.map(c => c.color));
    const picColors = new Set(counts.keys());
    if (picColors.size !== carColors.size || ![...carColors].every(c => picColors.has(c))) {
        console.error(`level ${level.id}: picture colors ${[...picColors]} != car colors ${[...carColors]}`);
        failed = true; continue;
    }

    // palette + top-first rows, run-length encoded per row
    const palette = {};
    for (const c of picColors) palette[LETTER[c]] = c;
    const rows = [];
    for (let y = scene.h - 1; y >= 0; y--) {
        rows.push(grid[y].map(c => LETTER[c]).join(''));
    }
    const rle = rows.map((row) => {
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
    level.picture = { w: PIC_W, h: scene.h, palette, rle };
    writeFileSync(path, JSON.stringify(level, null, 2) + '\n');
    writePreview(level.id, grid, counts);

    const caps = capacities(level, counts);
    const total = scene.h * PIC_W;
    const share = [...counts.entries()].map(([c, n]) => `${c}:${(100 * n / total).toFixed(1)}%`).join(' ');
    console.log(`level ${level.id} ${level.name} ${PIC_W}x${scene.h}  [${share}]`);
    console.log(`   caps: ${caps.join(',')}`);
}
process.exit(failed ? 1 : 0);
