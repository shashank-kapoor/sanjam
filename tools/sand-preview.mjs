// Offline sand-look tuner: simulates cars sweeping a level's SandGrid
// (per colour, left->right passes taking up to takePerColumn matching grains
// per column) and writes PNG snapshots at several drain stages.
//
//   node tools/sand-preview.mjs --level=1 [--mindrop=1] [--take=30] [--out=/tmp/pj/tune/L1]
//
// --mindrop sets SandGrid.riseMinDrop (how much taller a same-colour neighbour
// column must stand for the void to slide into it; 1 is the shipped default).
//
// PNGs (4px per grain) go to <out>_<pct>.png plus <out>_end.png, via PPM+sips.

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { SandGrid } from '../assets/core/SandGrid.ts';
import { DEFAULT_CONFIG, COLOR_HEX } from '../assets/core/config.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (const a of process.argv.slice(2)) {
    const m = a.replace(/^--/, '').split('=');
    args[m[0]] = m[1] ?? true;
}
const levelId = Number(args.level ?? 1);
const minDrop = Number(args.mindrop ?? DEFAULT_CONFIG.riseMinDrop);
const tag = args.tag ?? `md${minDrop}`;
const out = args.out ?? `/tmp/pj/tune/L${levelId}_${tag}`;
const take = Number(args.take ?? DEFAULT_CONFIG.takePerColumn);

const spec = JSON.parse(readFileSync(
    join(ROOT, 'assets', 'resources', 'levels',
        `level_${String(levelId).padStart(2, '0')}.json`), 'utf-8'));

const { grid, colorNames } = SandGrid.fromSpec(spec.picture, minDrop);

const hexToRgb = {};
for (const [name, hex] of Object.entries(COLOR_HEX)) {
    hexToRgb[name] = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)];
}
const rgb = colorNames.map(n => hexToRgb[n] ?? [255, 0, 255]);

function writePNG(path) {
    const s = 4, W = grid.w * s, H = grid.h * s;
    const buf = Buffer.alloc(W * H * 3);
    for (let r = 0; r < H; r++) {
        const gy = grid.h - 1 - Math.floor(r / s);
        for (let c = 0; c < W; c++) {
            const gx = Math.floor(c / s);
            const v = grid.cells[gx + gy * grid.w];
            const [R, G, B] = v === 255 ? [245, 242, 235] : rgb[v];
            const i = (r * W + c) * 3;
            buf[i] = R; buf[i + 1] = G; buf[i + 2] = B;
        }
    }
    const ppm = path.replace(/\.png$/, '.ppm');
    writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), buf]));
    execFileSync('sips', ['-s', 'format', 'png', ppm, '--out', path], { stdio: 'pipe' });
    rmSync(ppm);
    console.log(`  wrote ${path}`);
}

mkdirSync(dirname(out), { recursive: true });
const stages = [0.15, 0.4, 0.7, 0.95];
let stageIdx = 0;
const initial = grid.grainsLeft;
const maybeSnap = () => {
    const frac = 1 - grid.grainsLeft / initial;
    while (stageIdx < stages.length && frac >= stages[stageIdx]) {
        writePNG(`${out}_${Math.round(stages[stageIdx] * 100)}.png`);
        stageIdx++;
    }
};

// Car-like passes: repeatedly sweep the most-remaining EXPOSED colour
// left->right (what an optimal player would tap), until nothing is left.
console.log(`level ${levelId} riseMinDrop=${grid.riseMinDrop}: ${initial} grains`);

let removed = 0;
for (let pass = 0; pass < 200 && grid.grainsLeft > 0; pass++) {
    let col = -1;
    let most = 0;
    for (const c of grid.activeColors()) {
        if (grid.remainingByColor[c] > most) { most = grid.remainingByColor[c]; col = c; }
    }
    if (col < 0) break;
    let tookThisPass = 0;
    for (let x = 0; x < grid.w; x++) {
        for (let n = 0; n < take && grid.bottomColor(x) === col; n++) {
            grid.removeBottom(x);
            removed++;
            tookThisPass++;
        }
    }
    maybeSnap();
    if (tookThisPass === 0) break;
}
writePNG(`${out}_end.png`);
console.log(`removed=${removed} grainsLeft=${grid.grainsLeft}`);
