import { Color, Graphics, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { EMPTY, SandGrid } from '../core/SandGrid';
import { Picture } from '../core/Picture';
import { colorOf, DESIGN_W, makeNode } from './ui';
import { makeSprite } from './sprites';

/** Picture spans x from 0.16*1080 to 0.84*1080 so column centers match the core road mapping. */
const PIC_LEFT = 0.16 * 1080;
const PIC_W = 0.68 * 1080;
const FRAME = 44;
/** Glass-back gradient around #DCD7CC (top lighter, bottom darker). */
const BACK_TOP = [0xe4, 0xdf, 0xd4];
const BACK_BOT = [0xd0, 0xca, 0xbd];
const WOOD = [0xb8, 0x8a, 0x5a];
const WOOD_DARK = new Color(0x8f, 0x6a, 0x42, 255);
/** Falling grains acceleration (design px/s^2). */
const FALL_G = 2200;
/** Replay rate floor in grains/s; backlog * 4 kicks in above it. */
const REPLAY_MIN = 1500;
const REPLAY_FACTOR = 4;
const MAX_PARTICLES = 3000;
const MAX_SPAWN = 40;

/** Deterministic hash -> [0,1) used for per-grain shade + particle jitter. */
export function hash01(a: number, b: number, salt: number): number {
    let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(salt + 1, 83492791)) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x9e3779b1) >>> 0;
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** Jittered RGB for one grain; the shade byte travels with the grain as it moves. */
export function grainRGB(idx: number, shade: number, colorName: string, out: number[]): void {
    const hex = colorOf(colorName);
    const f = 0.86 + 0.22 * (shade / 255);
    out[0] = Math.max(0, Math.min(255, hex.r * f + (hash01(shade, idx, 1) - 0.5) * 6));
    out[1] = Math.max(0, Math.min(255, hex.g * f + (hash01(shade, idx, 2) - 0.5) * 6));
    out[2] = Math.max(0, Math.min(255, hex.b * f + (hash01(shade, idx, 3) - 0.5) * 6));
    // White sand needs a darker speckle or it disappears on the glass back.
    if (colorName === 'white') {
        const k = 0.78 + 0.18 * hash01(shade, idx, 4);
        out[0] *= k; out[1] *= k; out[2] *= k;
    }
}

interface Particle {
    x: number;
    y: number;
    vy: number;
    r: number;
    g: number;
    b: number;
    carId: number;
    /** Landing offset as a fraction (-0.35..0.35) of the car's on-road length. */
    ox: number;
    /** Frames left to flicker on the roof (>0 means landed). */
    landed: number;
    /** Seconds left to fade on the road surface (>0 means fading). */
    fade: number;
}

export interface CarTarget {
    /** Car centre x in strip-local (= design-centred) coords. */
    x: number;
    /** Car on-road length in design px. */
    len: number;
}

export class PictureView {
    readonly node: Node;
    private canvas: Node;
    private frameSpr: Sprite;
    private ledge: Graphics;
    private sprite: Sprite;
    private tex: Texture2D | null = null;
    private buf: Uint8Array | null = null;
    private pic: Picture | null = null;
    /** Display grid: replays the logic removals at a capped rate. */
    private display: SandGrid | null = null;
    private cell = 1;
    private picH = 0;
    private dirty = new Uint8Array(0);
    private needsUpload = false;
    private backRows: Uint8Array | null = null;

    /** FIFO of pending removals, encoded col*128 + carId, plus a head index. */
    private pending: number[] = [];
    private pendIdx = 0;
    private budget = 0;
    private readonly queuedByCar = new Map<number, number>();
    private readonly appliedByCar = new Map<number, number>();
    private readonly airByCar = new Map<number, number>();
    private assertFailed = false;
    /** Grains applied to the display grid in the last update (for Sfx). */
    applied = 0;

    // falling-grain strip (lives under a parent provided by GameRoot)
    private fallNode: Node | null = null;
    private fallSprite: Sprite | null = null;
    private fallTex: Texture2D | null = null;
    private fallBuf: Uint8Array | null = null;
    private texW = 0;
    private texH = 0;
    private stripH = 0;      // design px
    private roofLocal = 0;   // roof line in strip-local y
    private surfLocal = 0;   // road surface in strip-local y
    private particles: Particle[] = [];
    private fallHadContent = false;
    /** Visual car info (x + on-road length) for steering; null when untargetable. */
    carTarget: ((carId: number) => CarTarget | null) | null = null;

    constructor(parent: Node, zoneH: number) {
        this.node = makeNode('Picture', parent, 0, 0, DESIGN_W, zoneH);
        this.canvas = makeNode('Canvas', this.node, PIC_LEFT + PIC_W / 2 - 540, 0, PIC_W, zoneH);
        // 9-sliced wooden frame (behind the sand)
        this.frameSpr = makeSprite(this.canvas, 'Frame', 'wood_frame', PIC_W, zoneH, Sprite.Type.SLICED).sprite;
        const snode = makeNode('Sand', this.canvas, 0, 0, PIC_W, zoneH);
        this.sprite = snode.addComponent(Sprite);
        this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        // easel ledge under the frame
        const ln = makeNode('Ledge', this.canvas, 0, 0, PIC_W, 40);
        this.ledge = ln.addComponent(Graphics);
    }

    /** Attach the falling-grain strip; parentDesignY = parent's centre y in design coords. */
    attachFall(parent: Node, parentDesignY: number): void {
        this.fallParentY = parentDesignY;
        this.fallNode = makeNode('SandFall', parent, 0, 0, DESIGN_W, 64);
        this.fallSprite = this.fallNode.addComponent(Sprite);
        this.fallSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    }

    private fallParentY = 0;

    /**
     * Build the sand texture + display grid for a picture. `picZoneCy` is the
     * design-coord centre of the picture zone; `roofY`/`roadSurfY` are the
     * design-coord roof line of the road cars and the road surface.
     */
    build(pic: Picture, picZoneCy = 509, roofY = 96, roadSurfY = -19): void {
        this.pic = pic;
        this.cell = PIC_W / pic.w;
        this.picH = this.cell * pic.h;
        // Display grid starts identical to the logic grid and replays removals.
        this.display = pic.grid.clone();
        const shades = new Uint8Array(pic.w * pic.h);
        for (let x = 0; x < pic.w; x++) {
            for (let y = 0; y < this.display.height[x]; y++) {
                shades[x + y * pic.w] = Math.floor(hash01(x, y, 9) * 256);
            }
        }
        this.display.payload = shades;
        this.pending.length = 0;
        this.pendIdx = 0;
        this.budget = 0;
        this.queuedByCar.clear();
        this.appliedByCar.clear();
        this.airByCar.clear();
        this.assertFailed = false;
        this.dirty = new Uint8Array(pic.w).fill(1);
        this.needsUpload = true;
        this.particles.length = 0;
        this.fallHadContent = false;

        // glass-back vertical gradient, one RGB triple per texture row
        this.backRows = new Uint8Array(pic.h * 3);
        for (let r = 0; r < pic.h; r++) {
            const t = r / Math.max(1, pic.h - 1);
            for (let k = 0; k < 3; k++) {
                this.backRows[r * 3 + k] = BACK_TOP[k] + (BACK_BOT[k] - BACK_TOP[k]) * t;
            }
        }

        this.buf = new Uint8Array(pic.w * pic.h * 4);
        this.tex = new Texture2D();
        this.tex.reset({ width: pic.w, height: pic.h, format: Texture2D.PixelFormat.RGBA8888 });
        this.tex.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
        this.tex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
        const sf = new SpriteFrame();
        sf.texture = this.tex;
        this.sprite.spriteFrame = sf;
        this.sprite.node.getComponent(UITransform)!.setContentSize(PIC_W, this.picH);

        // 9-sliced wooden frame around the sand + easel ledge bar under it
        const w = PIC_W, h = this.picH;
        this.frameSpr.node.getComponent(UITransform)!.setContentSize(w + FRAME * 2, h + FRAME * 2);
        const lg = this.ledge;
        lg.clear();
        const ledgeW = w * 0.62;
        lg.node.setPosition(0, -h / 2 - FRAME - 14, 0);
        lg.fillColor = WOOD_DARK;
        lg.roundRect(-ledgeW / 2 - 6, -12, ledgeW + 12, 26, 12);
        lg.fill();
        lg.fillColor = new Color(WOOD[0], WOOD[1], WOOD[2], 255);
        lg.roundRect(-ledgeW / 2, -16, ledgeW, 30, 13);
        lg.fill();

        // falling strip: full design width, from inside the frame's bottom
        // border down past the roof line to the road surface (so stray grains
        // can be seen landing on the road when the car is gone).
        const stripTop = picZoneCy - this.picH / 2 - FRAME * 0.5;
        const stripBottom = roadSurfY;
        this.stripH = stripTop - stripBottom;
        const midY = (stripTop + stripBottom) / 2;
        this.roofLocal = roofY - midY;
        this.surfLocal = stripBottom - midY;
        if (this.fallNode && this.fallSprite) {
            this.texW = Math.max(4, Math.round(DESIGN_W / this.cell));
            this.texH = Math.max(4, Math.ceil(this.stripH / this.cell));
            this.fallBuf = new Uint8Array(this.texW * this.texH * 4);
            this.fallTex = new Texture2D();
            this.fallTex.reset({ width: this.texW, height: this.texH, format: Texture2D.PixelFormat.RGBA8888 });
            this.fallTex.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
            this.fallTex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
            const fsf = new SpriteFrame();
            fsf.texture = this.fallTex;
            this.fallSprite.spriteFrame = fsf;
            this.fallSprite.node.getComponent(UITransform)!.setContentSize(DESIGN_W, this.stripH);
            this.fallNode.setPosition(0, midY - this.fallParentY, 0);
            // Strip draws ABOVE the road cars so grains are seen landing on roofs.
            this.fallNode.setSiblingIndex(this.fallNode.parent!.children.length - 1);
        }
    }

    /** Collect event: queue `count` removals of `col` for the display replay. */
    onCollect(col: number, count: number, carId: number): void {
        if (!this.display) return;
        for (let i = 0; i < count; i++) {
            this.pending.push(col * 128 + carId);
        }
        this.queuedByCar.set(carId, (this.queuedByCar.get(carId) ?? 0) + count);
    }

    /** Queued removals + airborne grains for one car (used to hold carDone). */
    pendingFor(carId: number): number {
        return (this.queuedByCar.get(carId) ?? 0) + (this.airByCar.get(carId) ?? 0);
    }

    /** Visual fill fraction: applied grains that have already landed. */
    landedFrac(carId: number): number {
        const applied = this.appliedByCar.get(carId) ?? 0;
        if (applied <= 0) return 0;
        const air = this.airByCar.get(carId) ?? 0;
        return Math.max(0, Math.min(1, (applied - air) / applied));
    }

    /** Replay backlog length. */
    get queueLen(): number {
        return this.pending.length - this.pendIdx;
    }

    /** Airborne + roof-flickering grains. */
    get airborne(): number {
        return this.particles.length;
    }

    /** True once the display grid caught up and nothing is falling. */
    get drained(): boolean {
        return this.queueLen === 0 && this.particles.length === 0;
    }

    /** Replay pending removals, spawn particles on apply, redraw dirty cells. */
    update(dt: number): void {
        this.applied = 0;
        const display = this.display;
        const pic = this.pic;
        if (display && pic && this.buf && this.backRows && this.tex) {
            const backlog = this.queueLen;
            if (backlog > 0) {
                this.budget += Math.max(REPLAY_MIN, backlog * REPLAY_FACTOR) * dt;
                const n = Math.min(backlog, Math.floor(this.budget));
                if (n > 0) {
                    this.budget -= n;
                    const spawnN = Math.min(n, MAX_SPAWN);
                    const stride = n / spawnN;
                    let k = 0;
                    for (let i = 0; i < n; i++) {
                        const v = this.pending[this.pendIdx++];
                        const col = v >> 7;
                        const carId = v & 127;
                        this.queuedByCar.set(carId, (this.queuedByCar.get(carId) ?? 1) - 1);
                        const shade = display.payload ? display.payload[col] : 0;
                        const idx = display.removeBottom(col);
                        this.applied++;
                        this.appliedByCar.set(carId, (this.appliedByCar.get(carId) ?? 0) + 1);
                        for (const t of display.touched) this.dirty[t] = 1;
                        this.needsUpload = true;
                        if (i >= k * stride && k < spawnN && this.particles.length < MAX_PARTICLES) {
                            k++;
                            this.spawnParticle(col, carId, idx, shade);
                        }
                    }
                    if (this.pendIdx >= this.pending.length) {
                        this.pending.length = 0;
                        this.pendIdx = 0;
                    }
                }
            }
            if (this.needsUpload) {
                for (let c = 0; c < pic.w; c++) {
                    if (this.dirty[c]) {
                        this.writeColumn(c);
                        this.dirty[c] = 0;
                    }
                }
                this.tex.uploadData(this.buf);
                this.needsUpload = false;
            }
            // Dev assertion: once the queue is empty the display grid must be
            // bit-identical to the logic grid (same algorithm, same order).
            if (this.queueLen === 0 && !this.assertFailed
                && (display.hash() !== pic.grid.hash() || display.serial !== pic.grid.serial)) {
                this.assertFailed = true;
                console.error('PictureView desync: display grid diverged from logic grid');
            }
        }
        this.updateFall(dt);
    }

    private spawnParticle(col: number, carId: number, idx: number, shade: number): void {
        const pic = this.pic;
        if (!pic || idx === EMPTY) return;
        const rgb = [0, 0, 0];
        grainRGB(idx, shade, pic.colorNames[idx], rgb);
        const seed = this.display ? this.display.serial : 0;
        this.airByCar.set(carId, (this.airByCar.get(carId) ?? 0) + 1);
        this.particles.push({
            x: PIC_LEFT + (col + 0.5) * this.cell - 540 + (hash01(seed, col, 11) - 0.5) * 2 * this.cell,
            y: this.stripH / 2 - 2,
            vy: -(40 + hash01(col, seed, 7) * 120),
            r: rgb[0], g: rgb[1], b: rgb[2],
            carId,
            ox: (hash01(seed, col, 13) - 0.5) * 0.7,
            landed: 0,
            fade: 0,
        });
    }

    private updateFall(dt: number): void {
        if (!this.fallBuf || !this.fallTex || !this.pic) return;
        const grain = DESIGN_W / this.texW;
        const parts = this.particles;
        const roof = this.roofLocal;
        const surf = this.surfLocal;
        for (let i = parts.length - 1; i >= 0; i--) {
            const p = parts[i];
            if (p.landed > 0) {
                p.landed--;
                if (p.landed <= 0) {
                    this.airByCar.set(p.carId, (this.airByCar.get(p.carId) ?? 1) - 1);
                    parts.splice(i, 1);
                }
                continue;
            }
            p.vy -= FALL_G * dt;
            p.y += p.vy * dt;
            const t = this.carTarget ? this.carTarget(p.carId) : null;
            if (p.fade > 0) {
                p.fade -= dt;
                if (p.fade <= 0) {
                    this.airByCar.set(p.carId, (this.airByCar.get(p.carId) ?? 1) - 1);
                    parts.splice(i, 1);
                }
                continue;
            }
            if (t) {
                // Steer onto the car: strength ramps with fall progress u.
                const u = Math.max(0, Math.min(1, (this.stripH / 2 - 2 - p.y) / (this.stripH / 2 - 2 - roof)));
                const tx = t.x + p.ox * t.len;
                p.x += (tx - p.x) * (1 - Math.exp(-(4 + 40 * u * u) * dt));
                if (p.y <= roof) {
                    p.y = roof;
                    p.x = Math.max(t.x - t.len / 2, Math.min(t.x + t.len / 2, p.x));
                    p.landed = 2; // small pile flicker: drawn on the roof 2 more frames
                }
            } else if (p.y <= surf + 4) {
                p.fade = 0.08; // car gone: reach the road surface and fade out
            }
        }
        if (parts.length === 0 && !this.fallHadContent) return;
        this.fallBuf.fill(0);
        for (const p of parts) {
            const tx = Math.floor((p.x + 540) / grain);
            if (tx < 0 || tx >= this.texW) continue;
            const ty = Math.floor((this.stripH / 2 - p.y) / grain);
            const tall = p.vy < -700 ? 2 : 1;
            const alpha = p.fade > 0 ? Math.round(255 * p.fade / 0.08) : p.landed > 0 ? 160 + 95 * (p.landed % 2) : 255;
            for (let kk = 0; kk < tall; kk++) {
                const ry = ty + kk;
                if (ry < 0 || ry >= this.texH) continue;
                const o = (ry * this.texW + tx) * 4;
                this.fallBuf[o] = p.r;
                this.fallBuf[o + 1] = p.g;
                this.fallBuf[o + 2] = p.b;
                this.fallBuf[o + 3] = alpha;
            }
        }
        this.fallTex.uploadData(this.fallBuf);
        this.fallHadContent = parts.length > 0;
    }

    /** Rewrite one texture column from the display grid (row r = top). */
    private writeColumn(c: number): void {
        const display = this.display!;
        const pic = this.pic!;
        const buf = this.buf!;
        const w = pic.w;
        const h = pic.h;
        const cells = display.cells;
        const height = display.height;
        const payload = display.payload;
        const rgb = [0, 0, 0];
        for (let r = 0; r < h; r++) {
            const y = h - 1 - r;
            const o = (r * w + c) * 4;
            if (y < height[c]) {
                const i = c + y * w;
                grainRGB(cells[i], payload ? payload[i] : 0, pic.colorNames[cells[i]], rgb);
                buf[o] = rgb[0];
                buf[o + 1] = rgb[1];
                buf[o + 2] = rgb[2];
                buf[o + 3] = 255;
            } else {
                buf[o] = this.backRows![r * 3];
                buf[o + 1] = this.backRows![r * 3 + 1];
                buf[o + 2] = this.backRows![r * 3 + 2];
                buf[o + 3] = 255;
            }
        }
    }
}

/** Static sand-texture sprite of the finished artwork for the win popup. */
export function drawFullArt(parent: Node, pic: Picture, maxSize: number): Node {
    const tex = new Texture2D();
    tex.reset({ width: pic.w, height: pic.h, format: Texture2D.PixelFormat.RGBA8888 });
    tex.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
    const buf = new Uint8Array(pic.w * pic.h * 4);
    for (let r = 0; r < pic.h; r++) {
        const t = r / Math.max(1, pic.h - 1);
        for (let c = 0; c < pic.w; c++) {
            const o = (r * pic.w + c) * 4;
            buf[o] = BACK_TOP[0] + (BACK_BOT[0] - BACK_TOP[0]) * t;
            buf[o + 1] = BACK_TOP[1] + (BACK_BOT[1] - BACK_TOP[1]) * t;
            buf[o + 2] = BACK_TOP[2] + (BACK_BOT[2] - BACK_TOP[2]) * t;
            buf[o + 3] = 255;
        }
    }
    const rgb = [0, 0, 0];
    pic.forEachInitial((x, y, idx) => {
        const shade = Math.floor(hash01(x, y, 9) * 256);
        grainRGB(idx, shade, pic.colorNames[idx], rgb);
        const o = ((pic.h - 1 - y) * pic.w + x) * 4;
        buf[o] = rgb[0];
        buf[o + 1] = rgb[1];
        buf[o + 2] = rgb[2];
        buf[o + 3] = 255;
    });
    tex.uploadData(buf);
    const sf = new SpriteFrame();
    sf.texture = tex;
    const scale = Math.min(maxSize / pic.w, (maxSize * 0.8) / pic.h);
    const w = pic.w * scale;
    const h = pic.h * scale;
    const n = makeNode('FullArt', parent, 0, 0, w + 28, h + 28);
    makeSprite(n, 'Frame', 'wood_frame', w + 28, h + 28, Sprite.Type.SLICED);
    const snode = makeNode('Art', n, 0, 0, w, h);
    const sp = snode.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = sf;
    return n;
}
