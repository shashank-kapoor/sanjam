import { Node, Sprite, SpriteFrame, Texture2D } from 'cc';
import { Picture } from '../core/Picture';
import type { PictureSpec } from '../core/types';
import { grainRGB, hash01 } from './PictureView';
import { makeNode } from './ui';
import { makeSprite } from './sprites';

const BACK_TOP = [0xe4, 0xdf, 0xd4];
const BACK_BOT = [0xd0, 0xca, 0xbd];

/**
 * A SpriteFrame of a level's initial sand picture, downsampled (nearest) to
 * at most `maxW` px wide. Used by the home hero and the gallery thumbnails.
 */
export function artFrame(spec: PictureSpec, maxW: number): SpriteFrame {
    const pic = Picture.fromSpec(spec);
    const srcW = pic.w, srcH = pic.h;
    const w = Math.min(maxW, srcW);
    const h = Math.max(1, Math.round(srcH * (w / srcW)));
    const buf = new Uint8Array(w * h * 4);
    const cells = new Uint8Array(srcW * srcH).fill(0xff);
    pic.forEachInitial((x, y, idx) => { cells[x + y * srcW] = idx; });
    const rgb = [0, 0, 0];
    for (let r = 0; r < h; r++) {
        const t = r / Math.max(1, h - 1);
        const sy = Math.min(srcH - 1, Math.floor(r * srcH / h));
        for (let c = 0; c < w; c++) {
            const sx = Math.min(srcW - 1, Math.floor(c * srcW / w));
            const o = (r * w + c) * 4;
            const idx = cells[sx + (srcH - 1 - sy) * srcW];
            if (idx !== 0xff) {
                const shade = Math.floor(hash01(sx, srcH - 1 - sy, 9) * 256);
                grainRGB(idx, shade, pic.colorNames[idx], rgb);
                buf[o] = rgb[0]; buf[o + 1] = rgb[1]; buf[o + 2] = rgb[2];
            } else {
                buf[o] = BACK_TOP[0] + (BACK_BOT[0] - BACK_TOP[0]) * t;
                buf[o + 1] = BACK_TOP[1] + (BACK_BOT[1] - BACK_TOP[1]) * t;
                buf[o + 2] = BACK_TOP[2] + (BACK_BOT[2] - BACK_TOP[2]) * t;
            }
            buf[o + 3] = 255;
        }
    }
    const tex = new Texture2D();
    tex.reset({ width: w, height: h, format: Texture2D.PixelFormat.RGBA8888 });
    tex.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
    tex.uploadData(buf);
    const sf = new SpriteFrame();
    sf.texture = tex;
    return sf;
}

/** Framed artwork node: wood_frame 9-slice around the picture sprite. */
export function framedArt(parent: Node, spec: PictureSpec, w: number, name = 'Art'): Node {
    const sf = artFrame(spec, Math.min(240, Math.round(w)));
    const aspect = sf.originalSize.height / sf.originalSize.width;
    const h = w * aspect;
    const n = makeNode(name, parent, 0, 0, w + 44, h + 44);
    makeSprite(n, 'Frame', 'wood_frame', w + 44, h + 44, Sprite.Type.SLICED);
    const sn = makeNode('Img', n, 0, 0, w, h);
    const sp = sn.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = sf;
    return n;
}
