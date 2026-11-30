import {
    Color, Component, EventTouch, Label, Node,
    Sprite, tween, Tween, UIOpacity, UITransform, Vec3,
} from 'cc';
import type { Meta } from '../meta/Meta';
import { MAX_LIVES } from '../meta/Economy';
import { Spring } from './motion';
import { Sfx } from './Sfx';
import { makeSprite, spriteFrame } from './sprites';
import {
    BtnVariant, DESIGN_W, OUT_BROWN, TXT_CREAM, WHITE, coverH, hexColor,
    makeGameLabel, makeLabel, makeNode, makePopup,
} from './ui';

export function btn(cb: () => void): () => void {
    return () => {
        Sfx.unlock();
        Sfx.button();
        cb();
    };
}

/** Sprite icon placed on a node's face. */
export function iconSprite(
    parent: Node,
    frame: string,
    size: number,
    tint: Color | null = null,
): { node: Node; sprite: Sprite } {
    const s = makeSprite(parent, `Icon_${frame}`, frame, size, size);
    if (tint) s.sprite.color = tint;
    return s;
}

/** Round button (btnr_<variant>) carrying a sprite icon (96 px floor). */
export function iconButton(
    parent: Node,
    name: string,
    size: number,
    icon: string,
    cb: () => void,
    opts: { variant?: BtnVariant; tint?: Color | null } = {},
): { node: Node; face: Node; sprite: Sprite } {
    const w = Math.max(96, size);
    const n = makeNode(name, parent, 0, 0, w, w);
    const face = makeNode('Face', n, 0, 0, w, w);
    // btnr textures carry shadow margins: render 1.3x so the disc reads ~w.
    makeSprite(face, 'Bg', `btnr_${opts.variant ?? 'blue'}`, w * 1.3, w * 1.3);
    const { sprite } = iconSprite(face, icon, w * 0.56, opts.tint ?? null);
    const down = () => {
        tween(face).stop();
        tween(face).to(0.06, { position: new Vec3(0, -6, 0), scale: new Vec3(0.97, 0.97, 1) }).start();
    };
    const up = () => {
        tween(face).stop();
        tween(face).to(0.22, { position: new Vec3(0, 0, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    };
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        e.propagationStopped = true;
        down();
    });
    n.on(Node.EventType.TOUCH_CANCEL, up);
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        up();
        btn(cb)();
    });
    return { node: n, face, sprite };
}

/** Dark capsule HUD pill (pill_dark 9-slice), h tall. */
export function makePillBase(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const n = makeNode(name, parent, x, y, w, h);
    makeSprite(n, 'PillBg', 'pill_dark', w, h, Sprite.Type.SLICED);
    return n;
}

/** Registry of coins pills; coinBurst targets whichever is on screen. */
const coinTargets: Node[] = [];

/** Coins pill: coin icon overlapping the left end, white outlined count. */
export function coinsPill(parent: Node, x: number, y: number, w = 250): {
    node: Node; setCoins(n: number, animate?: boolean): void; punch(): void;
} {
    const pill = makePillBase(parent, 'CoinsPill', x, y, w, 88);
    iconSprite(pill, 'icon_coin', 84).node.setPosition(-w / 2 + 34, 0, 0);
    const label = makeGameLabel(pill, '0', 44, { surface: 'dark', x: -w / 2 + 84, name: 'N' });
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    label.node.getComponent(UITransform)!.setContentSize(w - 100, 64);
    const shown = { v: 0 };
    coinTargets.push(pill);
    return {
        node: pill,
        setCoins(n: number, animate = false): void {
            Tween.stopAllByTarget(shown);
            if (!animate) {
                shown.v = n;
                label.string = String(n);
                return;
            }
            tween(shown).to(0.5, { v: n }, {
                onUpdate: () => { label.string = String(Math.round(shown.v)); },
            }).start();
        },
        punch(): void {
            tween(pill).stop();
            tween(pill)
                .to(0.09, { scale: new Vec3(1.14, 1.14, 1) })
                .to(0.14, { scale: new Vec3(1, 1, 1) })
                .start();
        },
    };
}

/** Lives pill: heart + count, sub-line 'Full' or the regen countdown. */
export function livesPill(
    parent: Node,
    x: number,
    y: number,
    meta: Meta,
    onTap: () => void,
): { node: Node; refresh(): void } {
    const pill = makePillBase(parent, 'LivesPill', x, y, 230, 96);
    const heart = iconSprite(pill, 'icon_heart', 72);
    heart.node.setPosition(-80, 4, 0);
    const count = makeGameLabel(pill, '5', 46, { surface: 'dark', x: -36, y: 16, name: 'N' });
    const sub = makeLabel(pill, 'Full', 24, TXT_CREAM, -36, -24, 'Sub');
    count.horizontalAlign = Label.HorizontalAlign.LEFT;
    count.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    sub.horizontalAlign = Label.HorizontalAlign.LEFT;
    sub.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    pill.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        btn(onTap)();
    });
    const refresh = () => {
        const lives = meta.lives;
        count.string = String(lives);
        if (lives >= MAX_LIVES) {
            sub.string = 'Full';
        } else {
            const s = Math.ceil(meta.msToNextLife() / 1000);
            sub.string = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        }
        heart.sprite.spriteFrame = spriteFrame(lives > 0 ? 'icon_heart' : 'icon_heart_off') ?? heart.sprite.spriteFrame;
    };
    refresh();
    return { node: pill, refresh };
}

/**
 * Home entry tile: illustrated icon on a `card` plate (220x220) with the
 * label below the plate (white + brown outline). `tagHost` overlaps the
 * plate's bottom edge for tag_price content; badge = red "!" disc.
 */
export function makeTile(
    parent: Node,
    name: string,
    icon: string,
    label: string,
    cb: () => void,
): {
    node: Node; plate: Node; iconSprite: Sprite; tagHost: Node;
    badge: Node; setBadge(on: boolean): void;
} {
    const w = 220, plateH = 220;
    const n = makeNode(name, parent, 0, 0, w, plateH + 46);
    const plate = makeNode('Plate', n, 0, 23, w, plateH);
    makeSprite(plate, 'CardBg', 'card', w, plateH, Sprite.Type.SLICED);
    const is = iconSprite(plate, icon, 128);
    is.node.setPosition(0, 6, 0);
    makeGameLabel(n, label, 32, { surface: 'backdrop', y: 23 - plateH / 2 - 28, name: 'TileLabel' });
    // price/check tag straddles the plate's top-right corner like a badge
    const tagHost = makeNode('TagHost', plate, w / 2 - 52, plateH / 2 - 16, w, 64);
    const badge = makeNode('Badge', plate, w / 2 - 18, plateH / 2 - 18, 52, 52);
    makeSprite(badge, 'Bg', 'badge_red', 52, 52);
    badge.active = false;
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        btn(cb)();
    });
    return { node: n, plate, iconSprite: is.sprite, tagHost, badge, setBadge: (on) => { badge.active = on; } };
}

/** tag_price capsule with an icon + text (e.g. coin + 100). */
export function priceTag(
    parent: Node,
    w: number,
    icon: string | null,
    text: string,
    iconSize = 34,
): Node {
    const n = makeNode('Tag', parent, 0, 0, w, 56);
    makeSprite(n, 'Bg', 'tag_price', w, 56, Sprite.Type.SLICED);
    if (icon) iconSprite(n, icon, iconSize).node.setPosition(-w / 2 + 40, 0, 0);
    makeGameLabel(n, text, 30, { surface: 'dark', x: icon ? 14 : 0, name: 'T' });
    return n;
}

/** Ribbon banner at an arbitrary position; returns the ribbon node. */
export function ribbonAt(
    parent: Node,
    text: string,
    color: BtnVariant = 'orange',
    x = 0,
    y = 0,
    w?: number,
): { node: Node; label: Label } {
    // centre section must hold the text + 2x28 px breathing room; the
    // notched ends eat 66 px each side.
    const rw = Math.max(w ?? 0, 320, 196 + text.length * 26);
    const rh = rw * (160 / 512) * 0.9;
    const n = makeNode('Ribbon', parent, x, y, rw, rh);
    makeSprite(n, 'Bg', `ribbon_${color}`, rw, rh, Sprite.Type.SLICED);
    // ribbon face occupies tex y 14..100 of 160 -> its centre is +14.4% of rh
    // above the node centre; Baloo sits ~1% low, so +0.13 reads centred.
    const label = makeGameLabel(n, text, Math.min(46, rh * 0.42), { surface: color, y: rh * 0.13 });
    return { node: n, label };
}

/** Ribbon title overlapping a popup panel's top edge. */
export function ribbonTitle(
    panel: Node,
    text: string,
    color: BtnVariant = 'orange',
    w?: number,
): Node {
    const ph = panel.getComponent(UITransform)!.contentSize.height;
    return ribbonAt(panel, text, color, 0, ph / 2, w).node;
}

/** Small wooden-panel content box (inset 9-slice). */
export function insetBox(parent: Node, x: number, y: number, w: number, h: number): Node {
    const n = makeNode('Inset', parent, x, y, w, h);
    makeSprite(n, 'Bg', 'inset', w, h, Sprite.Type.SLICED);
    return n;
}

/** Single-popup-at-a-time host: dim fade-in, panel springs 0.8 -> 1. */
export class PopupHost {
    private root: Node | null = null;
    private panel: Node | null = null;
    private spring: Spring | null = null;
    /** Called whenever a popup opens/closes (e.g. gate lot input). */
    onOpenChange: ((open: boolean) => void) | null = null;
    /** Called right before close() destroys the popup. */
    onWillClose: (() => void) | null = null;

    constructor(private readonly parent: Node) {}

    get isOpen(): boolean { return !!this.root; }
    get panelNode(): Node | null { return this.panel; }

    open(w: number, h: number): Node | null {
        if (this.root) return null;
        const { root, panel } = makePopup(this.parent, w, h);
        this.root = root;
        this.panel = panel;
        const op = root.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op).to(0.22, { opacity: 255 }).start();
        panel.setScale(0.8, 0.8, 1);
        this.spring = new Spring(1, 15, 0.5);
        this.spring.v = 0.8;
        this.onOpenChange?.(true);
        return panel;
    }

    close(): void {
        this.onWillClose?.();
        if (this.root) {
            this.root.destroy();
            this.root = null;
            this.panel = null;
            this.spring = null;
        }
        this.onOpenChange?.(false);
    }

    update(dt: number): void {
        if (this.spring && this.panel) {
            const s = this.spring.step(dt);
            this.panel.setScale(s, s, 1);
            if (this.spring.settled) this.spring = null;
        }
    }
}

/** Round red close button overlapping the panel's top-right corner. */
export function popupClose(panel: Node, host: PopupHost, x?: number, y?: number): void {
    const s = panel.getComponent(UITransform)!.contentSize;
    const b = iconButton(panel, 'BtnClose', 96, 'icon_close', () => host.close(), { variant: 'red' });
    b.node.setPosition(x ?? s.width / 2 - 8, y ?? s.height / 2 - 8, 0);
}

let toastLayer: Node | null = null;
export function setToastLayer(n: Node): void { toastLayer = n; }

/** Dark capsule toast that fades out; multiple toasts stack by replacing. */
export function toast(text: string, parent?: Node): void {
    const host = parent ?? toastLayer;
    if (!host) return;
    for (const c of [...host.children]) {
        if (c.name === 'Toast') c.destroy();
    }
    const w = Math.max(520, 140 + text.length * 24);
    const n = makeNode('Toast', host, 0, -700, w, 96);
    makeSprite(n, 'Bg', 'pill_dark', w, 96, Sprite.Type.SLICED);
    makeGameLabel(n, text, 34, { surface: 'dark' });
    const op = n.addComponent(UIOpacity);
    tween(op).delay(1.2).to(0.4, { opacity: 0 }).call(() => n.destroy()).start();
}

/**
 * Reward juice: `count` coin sprites fly on curved paths from `fromNode`
 * to the currently-visible coins pill, 0.6 s each, staggered 30 ms; the
 * pill punches on every arrival (coin tick sfx).
 */
export function coinBurst(fromNode: Node, count = 12): void {
    const layer = toastLayer;
    if (!layer) return;
    const toNode = coinTargets.find(t => t.activeInHierarchy);
    if (!toNode) return;
    const from = fromNode.getWorldPosition();
    const to = toNode.getWorldPosition();
    const lu = layer.getComponent(UITransform)!;
    for (let i = 0; i < count; i++) {
        const c = makeSprite(layer, 'FlyCoin', 'icon_coin', 56, 56);
        const start = lu.convertToNodeSpaceAR(from);
        const end = lu.convertToNodeSpaceAR(to);
        const mid = start.clone().lerp(end, 0.5);
        mid.x += (Math.random() - 0.5) * 360;
        mid.y += 120 + Math.random() * 160;
        c.node.setPosition(start);
        const delay = i * 0.03;
        let t = -delay;
        c.node.active = false;
        const tick = c.node.addComponent(Tick);
        tick.cb = (dt) => {
            t += dt;
            if (t < 0) return;
            c.node.active = true;
            const k = Math.min(1, t / 0.6);
            const e = k * (2 - k); // easeOut
            const a = start.clone().lerp(mid, e);
            const b = mid.clone().lerp(end, e);
            const p = a.lerp(b, e);
            c.node.setPosition(p.x, p.y, 0);
            if (k >= 1) {
                tick.cb = null;
                c.node.destroy();
                Sfx.coinTick();
                tween(toNode).stop();
                tween(toNode).to(0.09, { scale: new Vec3(1.12, 1.12, 1) }).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
            }
        };
    }
}

/** Frame of a palette colour for small UI flourishes. */
export function sandColor(name: string): Color {
    return hexColor({ red: '#E53935', orange: '#FB8C00', yellow: '#FDD835', green: '#43A047', blue: '#1E88E5', purple: '#8E24AA', pink: '#F06292', white: '#F4F1EA' }[name] ?? '#999999');
}

class Tick extends Component {
    cb: ((dt: number) => void) | null = null;
    update(dt: number): void { this.cb?.(dt); }
}

/** Run cb every frame while the node lives (countdowns, spinners). */
export function onTick(node: Node, cb: (dt: number) => void): void {
    node.addComponent(Tick).cb = cb;
}
