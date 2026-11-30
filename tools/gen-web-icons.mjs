// Web icons for build-templates/web-mobile: favicon-32, apple-touch-icon (180),
// manifest icon-192 / icon-512, all downscaled from tools/out/app_icon_1024.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png.mjs';

const SRC = fileURLToPath(new URL('./out/app_icon_1024.png', import.meta.url));
const DST = fileURLToPath(new URL('../build-templates/web-mobile', import.meta.url));
const { w: sw, h: sh, data: src } = decodePng(readFileSync(SRC));

function resize(tw, th) {
    const out = new Uint8Array(tw * th * 4);
    for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
            // box-average over the source region for this texel
            const x0 = (x * sw) / tw, x1 = ((x + 1) * sw) / tw;
            const y0 = (y * sh) / th, y1 = ((y + 1) * sh) / th;
            let r = 0, g = 0, b = 0, a = 0, n = 0;
            for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
                for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
                    const wx = Math.min(x1, xx + 1) - Math.max(x0, xx);
                    const wy = Math.min(y1, yy + 1) - Math.max(y0, yy);
                    const i = (yy * sw + xx) * 4, w = wx * wy;
                    r += src[i] * w; g += src[i + 1] * w; b += src[i + 2] * w; a += src[i + 3] * w;
                    n += w;
                }
            }
            const o = (y * tw + x) * 4;
            out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
        }
    }
    return out;
}

for (const [name, size] of [
    ['favicon-32.png', 32],
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
]) {
    const buf = encodePng(size, size, resize(size, size));
    writeFileSync(`${DST}/${name}`, buf);
    console.log('wrote', name, buf.length, 'bytes');
}
