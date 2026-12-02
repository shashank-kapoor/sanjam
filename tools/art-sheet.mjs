// Contact sheets of all level pictures: 25 per sheet, 2 px per grain,
// level number under each. Writes /tmp/pj/levels/art_sheet_1..4.png.
// Run: node --import tools/ts-esm.mjs tools/art-sheet.mjs

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { specRows } from '../assets/core/SandGrid.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = join(ROOT, 'assets', 'resources', 'levels');
const OUT = '/tmp/pj/levels';
const SCALE = 2;
const LABEL_H = 26;          // px under each picture for the level number
const COLS = 5, ROWS = 5;    // 25 per sheet
const PAD = 12;

const HEX = {
    red: '#D3222A', orange: '#FF7A00', yellow: '#FFD21F', green: '#2E9E3F',
    blue: '#2D8BE8', purple: '#7B2FB5', pink: '#F79AC0', white: '#F4ECDD',
};
// 4x5 pixel font for digits (level numbers 1..100)
const FONT = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'],
    '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'],
};
const CREAM = [0xfa, 0xf6, 0xec];
const INK = [0x4a, 0x47, 0x42];

const files = readdirSync(LEVELS).filter(f => f.endsWith('.json')).sort();
const levels = files.map(f => JSON.parse(readFileSync(join(LEVELS, f), 'utf8')));

// Cell size adapts to the biggest picture on each sheet (240x200 on the
// 101-120 band vs 180x150 below).
for (let s = 0; s < Math.ceil(levels.length / (COLS * ROWS)); s++) {
    const slice = levels.slice(s * COLS * ROWS, (s + 1) * COLS * ROWS);
    let maxW = 0, maxH = 0;
    const sliceRows = slice.map((lv) => {
        const rows = specRows(lv.picture);
        maxW = Math.max(maxW, rows[0].length);
        maxH = Math.max(maxH, rows.length);
        return rows;
    });
    const picW = maxW * SCALE, picH = maxH * SCALE;
    const cellW = picW + PAD * 2, cellH = picH + LABEL_H + PAD * 2;
    const sheetW = COLS * cellW, sheetH = ROWS * cellH;
    const buf = Buffer.alloc(sheetW * sheetH * 3);
    for (let i = 0; i < buf.length; i += 3) {
        buf[i] = CREAM[0]; buf[i + 1] = CREAM[1]; buf[i + 2] = CREAM[2];
    }
    const put = (x, y, rgb) => {
        if (x < 0 || y < 0 || x >= sheetW || y >= sheetH) return;
        const o = (y * sheetW + x) * 3;
        buf[o] = rgb[0]; buf[o + 1] = rgb[1]; buf[o + 2] = rgb[2];
    };
    for (let k = 0; k < COLS * ROWS; k++) {
        const idx = s * COLS * ROWS + k;
        if (idx >= levels.length) break;
        const lv = levels[idx];
        const rows = sliceRows[k];
        const h = rows.length, w = rows[0].length;
        const cx = (k % COLS) * cellW + PAD;
        const cy = Math.floor(k / COLS) * cellH + PAD;
        // picture (top-first rows -> screen top)
        for (let r = 0; r < h; r++) {
            for (let c = 0; c < w; c++) {
                const hex = HEX[lv.picture.palette[rows[r][c]]] ?? '#999999';
                const rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
                for (let dy = 0; dy < SCALE; dy++) {
                    for (let dx = 0; dx < SCALE; dx++) {
                        put(cx + c * SCALE + dx, cy + r * SCALE + dy, rgb);
                    }
                }
            }
        }
        // label
        const text = String(lv.id);
        const lw = text.length * 4 * 3;
        let lx = cx + Math.floor((picW - lw) / 2);
        const ly = cy + picH + 8;
        for (const chd of text) {
            const glyph = FONT[chd];
            for (let gy2 = 0; gy2 < 5; gy2++) {
                for (let gx2 = 0; gx2 < 3; gx2++) {
                    if (glyph[gy2][gx2] === '1') {
                        for (let d = 0; d < 3; d++) {
                            for (let e = 0; e < 3; e++) {
                                put(lx + gx2 * 3 + e, ly + gy2 * 3 + d, INK);
                            }
                        }
                    }
                }
            }
            lx += 4 * 3;
        }
    }
    const ppm = join(OUT, `art_sheet_${s + 1}.ppm`);
    const png = join(OUT, `art_sheet_${s + 1}.png`);
    writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${sheetW} ${sheetH}\n255\n`), buf]));
    execFileSync('sips', ['-s', 'format', 'png', ppm, '--out', png]);
    console.log('wrote', png);
}
