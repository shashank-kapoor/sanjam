// Brand assets for Sand Jam: the 'wordmark' sprite (letters filled with
// sand grains) and tools/out/app_icon_1024.png. Run via gen-sprites.mjs or
// standalone. Uses the tiny PNG codec in tools/png.mjs.
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'assets', 'resources', 'sprites');
const TOOLS_OUT = join(ROOT, 'tools', 'out');
const FONT = join(ROOT, 'assets', 'resources', 'fonts', 'Baloo2-ExtraBold.ttf');
mkdirSync(OUT, { recursive: true });
mkdirSync(TOOLS_OUT, { recursive: true });

const SAND = ['#D3222A', '#FF7A00', '#FFD21F', '#2E9E3F', '#2D8BE8', '#7B2FB5', '#F79AC0'];
const INK = [0x4a, 0x47, 0x42];

function renderPng(svg, font = false) {
    const opts = { background: 'rgba(0,0,0,0)', fitTo: { mode: 'original' } };
    if (font) {
        opts.font = { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: 'Baloo 2' };
    }
    return new Resvg(svg, opts).render().asPng();
}

// deterministic per-cell jitter, same spirit as the picture grain shades
function hash01(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + s * 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function alphaMask(buf) {
    const { w, h, data } = decodePng(buf);
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) a[i] = data[i * 4 + 3];
    return { w, h, a };
}

function cropBbox(m) {
    let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
    for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
            if (m.a[y * m.w + x] > 40) {
                if (x < x0) x0 = x; if (x > x1) x1 = x;
                if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
        }
    }
    return x1 < 0 ? null : { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Dilate a binary mask by r px (disk, two-pass diamond then box round). */
function dilate(src, r) {
    const { w, h, a } = src;
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (a[y * w + x] <= 40) continue;
            for (let dy = -r; dy <= r; dy++) {
                const yy = y + dy;
                if (yy < 0 || yy >= h) continue;
                const dx = Math.round(Math.sqrt(r * r - dy * dy));
                for (let xx = Math.max(0, x - dx); xx <= Math.min(w - 1, x + dx); xx++) {
                    out[yy * w + xx] = 255;
                }
            }
        }
    }
    return { w, h, a: out };
}

/* --------------------------------- wordmark --------------------------------- */

function letterMask(ch, fontSize = 400, rot = 0) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
      <g transform="rotate(${rot} 320 320)">
      <text x="40" y="450" font-family="Baloo 2" font-weight="800" font-size="${fontSize}" fill="#fff">${ch}</text>
      </g></svg>`;
    const m = alphaMask(renderPng(svg, true));
    const bb = cropBbox(m);
    if (!bb) return null;
    // crop
    const a = new Uint8Array(bb.w * bb.h);
    for (let y = 0; y < bb.h; y++) {
        for (let x = 0; x < bb.w; x++) a[y * bb.w + x] = m.a[(y + bb.y0) * m.w + x + bb.x0];
    }
    return { w: bb.w, h: bb.h, a };
}

function buildWordmark() {
    const letters = 'SandJam'.split('');
    // bouncy logo layout: alternate +-4 deg rotation and a per-letter baseline
    // offset; letters overlap slightly and stack left->right.
    const ROT = [-4, 3.5, -3, 4, -3.5, 3, -4];
    const LIFT = [10, -14, 8, -10, 6, -12, 8];
    const masks = letters.map((c, i) => letterMask(c, 400, ROT[i % ROT.length]));
    const GAP = -34, SPACE = 96;
    const widths = masks.map(m => m.w);
    const total = widths.reduce((a, b) => a + b, 0) + GAP * (letters.length - 1) + SPACE;
    const W = Math.max(1400, total + 160), H = 470;
    const scale = Math.min(1, 360 / Math.max(...masks.map(m => m.h)), (W - 160) / total);
    const px = new Uint8Array(W * H * 4); // transparent
    let x = Math.round((W - total * scale) / 2);
    const placed = [];
    const baseY = Math.round(H / 2);
    for (let i = 0; i < letters.length; i++) {
        const m = masks[i];
        const sw = Math.round(m.w * scale), sh = Math.round(m.h * scale);
        const top = baseY - Math.round(sh / 2) + Math.round(LIFT[i % LIFT.length]);
        placed.push({ m, x, top, sw, sh, color: SAND[i % SAND.length] });
        x += sw + GAP + (i === 3 ? SPACE : 0);
    }
    // union mask (for outline + shadow)
    const uni = new Uint8Array(W * H);
    for (const p of placed) {
        for (let y = 0; y < p.sh; y++) {
            for (let xx = 0; xx < p.sw; xx++) {
                const sx = Math.min(p.m.w - 1, Math.floor(xx / scale));
                const sy = Math.min(p.m.h - 1, Math.floor(y / scale));
                const a = p.m.a[sy * p.m.w + sx];
                const o = (p.top + y) * W + p.x + xx;
                if (a > uni[o]) uni[o] = a;
            }
        }
    }
    const whiteRing = dilate({ w: W, h: H, a: uni }, 22).a;
    const inkRing = dilate({ w: W, h: H, a: uni }, 12).a;
    const setPx = (X, Y, r, g, b, a) => {
        if (X < 0 || Y < 0 || X >= W || Y >= H) return;
        const o = (Y * W + X) * 4;
        const ia = a / 255;
        px[o] = Math.round(r * ia + px[o] * (1 - ia));
        px[o + 1] = Math.round(g * ia + px[o + 1] * (1 - ia));
        px[o + 2] = Math.round(b * ia + px[o + 2] * (1 - ia));
        px[o + 3] = Math.max(px[o + 3], a);
    };
    // soft shadow under the white ring: two offset passes
    for (let y = 0; y < H; y++) {
        for (let X = 0; X < W; X++) {
            if (whiteRing[y * W + X] > 0) {
                setPx(X, y + 16, 0x3a, 0x2a, 0x1c, 70);
                setPx(X + 4, y + 24, 0x3a, 0x2a, 0x1c, 50);
            }
        }
    }
    // white outer stroke, then the dark-brown outline
    for (let y = 0; y < H; y++) {
        for (let X = 0; X < W; X++) {
            if (whiteRing[y * W + X] > 0) setPx(X, y, 0xff, 0xff, 0xff, 255);
        }
    }
    for (let y = 0; y < H; y++) {
        for (let X = 0; X < W; X++) {
            if (inkRing[y * W + X] > 0) setPx(X, y, 0x4a, 0x33, 0x20, 255);
        }
    }
    // sand fill per letter, 4-px grain cells, stacked left->right
    for (const p of placed) {
        const hex = p.color;
        const cr = parseInt(hex.slice(1, 3), 16), cg = parseInt(hex.slice(3, 5), 16), cb = parseInt(hex.slice(5, 7), 16);
        for (let cy = 0; cy < p.sh; cy += 4) {
            for (let cx = 0; cx < p.sw; cx += 4) {
                const j = 0.82 + hash01(cx >> 2, cy >> 2, 9) * 0.36;
                const rr = Math.min(255, Math.round(cr * j));
                const gg = Math.min(255, Math.round(cg * j));
                const bb = Math.min(255, Math.round(cb * j));
                for (let dy = 0; dy < 4; dy++) {
                    for (let dx = 0; dx < 4; dx++) {
                        const Y = p.top + cy + dy, X = p.x + cx + dx;
                        if (Y >= H || X >= W) continue;
                        const sx = Math.min(p.m.w - 1, Math.floor((cx + dx) / scale));
                        const sy = Math.min(p.m.h - 1, Math.floor((cy + dy) / scale));
                        const a = p.m.a[sy * p.m.w + sx];
                        if (a > 60) setPx(X, Y, rr, gg, bb, Math.min(255, a + 60));
                    }
                }
            }
        }
        // specular arc: whiten the top-left of the letter's own mask
        for (let y = 0; y < p.sh; y++) {
            for (let xx = 0; xx < p.sw; xx++) {
                const u = xx / p.sw, v = y / p.sh;
                if (v > 0.30 || u > 0.62) continue;
                const sx = Math.min(p.m.w - 1, Math.floor(xx / scale));
                const sy = Math.min(p.m.h - 1, Math.floor(y / scale));
                const a = p.m.a[sy * p.m.w + sx];
                if (a <= 60) continue;
                const fall = (1 - v / 0.30) * (1 - u / 0.62);
                const Y = p.top + y, X = p.x + xx;
                const o = (Y * W + X) * 4;
                const k = Math.min(0.5, fall * 0.55) * (a / 255);
                px[o] = Math.round(px[o] + (255 - px[o]) * k);
                px[o + 1] = Math.round(px[o + 1] + (255 - px[o + 1]) * k);
                px[o + 2] = Math.round(px[o + 2] + (255 - px[o + 2]) * k);
            }
        }
    }
    writeFileSync(`${OUT}/wordmark.png`, encodePng(W, H, px));
    console.log('wrote wordmark.png', W, 'x', H);
}

/* --------------------------------- app icon --------------------------------- */

function buildAppIcon() {
    const S = 1024;
    // wavy sand bands (horizontal, gently slanted) + red car top view centred
    let bands = '';
    const bandCols = [...SAND, '#F4ECDD'];
    const bh = S / bandCols.length + 30;
    bandCols.forEach((c, i) => {
        const y = i * (S / bandCols.length) - 15;
        bands += `<path d="M-20 ${y} Q 256 ${y + 26} 512 ${y} T 1044 ${y} L1044 ${y + bh} Q 768 ${y + bh - 26} 512 ${y + bh} T -20 ${y + bh} Z" fill="${c}"/>`;
    });
    // the actual model-1 toy car from the sprite set, tinted red, tilted
    const layer = (n) => `data:image/png;base64,${readFileSync(`${OUT}/car_1_r_${n}.png`).toString('base64')}`;
    const red = '#D3222A';
    const tint = `<filter id="red"><feColorMatrix type="matrix" values="${parseInt(red.slice(1, 3), 16) / 255} 0 0 0 0  0 ${parseInt(red.slice(3, 5), 16) / 255} 0 0 0  0 0 ${parseInt(red.slice(5, 7), 16) / 255} 0 0  0 0 0 1 0"/></filter>`;
    const carW = 860, carH = 860;
    const car = `
      <defs>${tint}</defs>
      <g transform="translate(${S / 2} ${S / 2 + 30}) rotate(-8)">
        <image href="${layer('under')}" x="${-carW / 2}" y="${-carH / 2}" width="${carW}" height="${carH}"/>
        <image href="${layer('body')}" x="${-carW / 2}" y="${-carH / 2}" width="${carW}" height="${carH}" filter="url(#red)"/>
        <image href="${layer('detail')}" x="${-carW / 2}" y="${-carH / 2}" width="${carW}" height="${carH}"/>
      </g>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="#F4ECDD"/>${bands}${car}</svg>`;
    const { data } = decodePng(renderPng(svg));
    // grain jitter per 6-px cell over every opaque pixel
    for (let cy = 0; cy < S; cy += 6) {
        for (let cx = 0; cx < S; cx += 6) {
            const j = 0.85 + hash01(cx / 6, cy / 6, 5) * 0.30;
            for (let dy = 0; dy < 6; dy++) {
                for (let dx = 0; dx < 6; dx++) {
                    const o = ((cy + dy) * S + cx + dx) * 4;
                    data[o] = Math.min(255, Math.round(data[o] * j));
                    data[o + 1] = Math.min(255, Math.round(data[o + 1] * j));
                    data[o + 2] = Math.min(255, Math.round(data[o + 2] * j));
                }
            }
        }
    }
    writeFileSync(`${TOOLS_OUT}/app_icon_1024.png`, encodePng(S, S, data));
    console.log('wrote app_icon_1024.png');
}

buildWordmark();
buildAppIcon();
