import {
    Color, Graphics, Label, LabelOutline, LabelShadow, Node, Sprite,
    UITransform, EventTouch, Layers, BlockInputEvents, Vec2, Vec3, tween, view,
} from 'cc';
import { COLOR_HEX } from '../core/config';
import { FONTS, makeSprite, spriteFrame } from './sprites';

export const DESIGN_W = 1080;
export const DESIGN_H = 1920;
export const VERSION = 'v0.4.0';

/** Debug tools: only when the page URL carries ?debug (absent on native). */
export const DEBUG = (() => {
    try {
        return typeof location !== 'undefined' && /[?&]debug\b/.test(location.search);
    } catch {
        return false;
    }
})();

export const CREAM = new Color(0xfa, 0xf6, 0xec, 255);
export const INK = new Color(0x4a, 0x47, 0x42, 255);
export const INK_SOFT = new Color(0x8a, 0x86, 0x7d, 255);
export const ACCENT = new Color(0xfb, 0x8c, 0x00, 255);
export const LOT_BG = new Color(0xe6, 0xe3, 0xdc, 255);
export const LOT_LINE = new Color(0xd6, 0xd3, 0xcb, 255);
export const WALL = new Color(0x6b, 0x68, 0x62, 255);
export const ROAD_BG = new Color(0xee, 0xec, 0xe5, 255);
export const ROAD_DASH = new Color(0xcf, 0xcc, 0xc3, 255);
export const PANEL = new Color(0xff, 0xfd, 0xf7, 255);
export const SHADOW = new Color(0x00, 0x00, 0x00, 34);
export const BAD = new Color(0xe5, 0x39, 0x35, 255);
export const SKY = new Color(0xdc, 0xeb, 0xf2, 255);

// Stage-D type palette: warm-browns on paper, white+outline on surfaces.
export const TXT = new Color(0x5b, 0x46, 0x36, 255);          // warm brown on cream paper/cards
export const TXT_SOFT = new Color(0x8a, 0x72, 0x57, 255);     // secondary on paper
export const TXT_CREAM = new Color(0xf6, 0xe7, 0xc8, 255);    // sub-text on dark pills
export const OUT_BROWN = new Color(0x4a, 0x33, 0x20, 255);    // outline for text over the backdrop
export const WHITE = new Color(0xff, 0xff, 0xff, 255);

export type BtnVariant = 'orange' | 'green' | 'blue' | 'red' | 'grey';
/** Surface dark hues: label outlines + shadows sitting on that surface. */
export const SURFACE_DARK: Record<BtnVariant | 'dark' | 'backdrop', Color> = {
    orange: new Color(0x7d, 0x46, 0x00, 255),
    green: new Color(0x21, 0x50, 0x23, 255),
    blue: new Color(0x0f, 0x44, 0x72, 255),
    red: new Color(0x72, 0x1c, 0x1a, 255),
    grey: new Color(0x54, 0x51, 0x4d, 255),
    dark: new Color(0x24, 0x1a, 0x10, 255),      // pill_dark capsules
    backdrop: OUT_BROWN.clone(),                  // text floating over the scene
};

/** Design-space height that fills the screen: DESIGN_H, or more on tall
 * screens where FIXED_WIDTH exposes extra space above and below the
 * central 1080x1920 band. */
export function coverH(): number {
    const v = view.getVisibleSize();
    return Math.max(DESIGN_H, (DESIGN_W * v.height) / Math.max(1, v.width));
}

/** Warm-sand + sky fill covering the whole visible height (draw under the
 * screen backdrop sprites, which occupy the central band). */
export function drawBackdropFill(g: Graphics, ch: number): void {
    g.clear();
    g.fillColor = new Color(0xed, 0xdc, 0xb4, 255); // warm sand below
    g.fillRect(-DESIGN_W / 2, -ch / 2, DESIGN_W, ch);
    g.fill();
    const skyH = Math.max(0, ch / 2 - DESIGN_H / 2);
    if (skyH > 0) {
        g.fillColor = SKY;
        g.fillRect(-DESIGN_W / 2, DESIGN_H / 2, DESIGN_W, skyH);
        g.fill();
    }
}

export function hexColor(hex: string, out?: Color): Color {
    const c = out ?? new Color();
    Color.fromHEX(c, hex);
    c.a = 255;
    return c;
}

export function colorOf(name: string): Color {
    return hexColor((COLOR_HEX as Record<string, string>)[name] ?? '#999999');
}

export function lighten(c: Color, f: number): Color {
    return new Color(
        Math.round(c.r + (255 - c.r) * f),
        Math.round(c.g + (255 - c.g) * f),
        Math.round(c.b + (255 - c.b) * f),
        255,
    );
}

export function darken(c: Color, f: number): Color {
    return new Color(
        Math.round(c.r * (1 - f)),
        Math.round(c.g * (1 - f)),
        Math.round(c.b * (1 - f)),
        255,
    );
}

/** Create a node with a UITransform under parent (local coords, center anchor). */
export function makeNode(name: string, parent: Node, x: number, y: number, w: number, h: number): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.setPosition(x, y, 0);
    n.addComponent(UITransform).setContentSize(w, h);
    return n;
}

export function makeGraphics(node: Node): Graphics {
    return node.addComponent(Graphics);
}

/** Plain label (gameplay surfaces: lot, road, art) — warm ink on light. */
export function makeLabel(
    parent: Node,
    text: string,
    fontSize: number,
    color: Color = INK,
    x = 0,
    y = 0,
    name = 'Label',
    extraBold = false,
): Label {
    const n = makeNode(name, parent, x, y, 8, fontSize * 1.4);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = fontSize * 1.15;
    label.color = color;
    const font = extraBold ? FONTS.extra ?? FONTS.bold : FONTS.bold;
    if (font) label.font = font;
    return label;
}

export interface GameLabelOpts {
    /** Text colour; overridden to white when `surface` is set. */
    fill?: Color;
    /** Coloured surface the text sits on: white fill + dark-hue outline
     * (size/9, min 3) + a 0,-3 hard shadow of the same hue. */
    surface?: BtnVariant | 'dark' | 'backdrop';
    x?: number;
    y?: number;
    name?: string;
    /** UI text is Baloo 2 ExtraBold; pass false to use Bold. */
    extraBold?: boolean;
}

/** Chrome label: ExtraBold, optional outline+shadow per the UI kit rules. */
export function makeGameLabel(
    parent: Node,
    text: string,
    fontSize: number,
    opts: GameLabelOpts = {},
): Label {
    const { surface, fill, extraBold = true } = opts;
    const label = makeLabel(
        parent, text, fontSize,
        surface ? WHITE : (fill ?? TXT),
        opts.x ?? 0, opts.y ?? 0, opts.name ?? 'GLabel', extraBold,
    );
    if (surface) {
        const dark = SURFACE_DARK[surface];
        const ol = label.node.addComponent(LabelOutline);
        ol.color = dark;
        ol.width = Math.max(3, Math.round(fontSize / 9));
        const sh = label.node.addComponent(LabelShadow);
        sh.color = dark;
        sh.offset = new Vec2(0, -3);
        sh.blur = 0;
    }
    return label;
}

/** Sprite-face button (9-slice btn_<variant>); the face node is named 'Face'. */
export function makeButton(
    parent: Node,
    name: string,
    label: string,
    w: number,
    h: number,
    variant: BtnVariant,
    cb: () => void,
): Node {
    h = Math.max(h, 96);
    const n = makeNode(name, parent, 0, 0, w, h);
    const face = makeNode('Face', n, 0, 0, w, h);
    makeSprite(face, 'Bg', `btn_${variant}`, w, h, Sprite.Type.SLICED);
    if (label) {
        // btn_ face centre sits +4.4% of h above node centre (lip+shadow below)
        makeGameLabel(face, label, Math.min(48, h * 0.4), {
            surface: variant === 'grey' ? 'grey' : variant, y: h * 0.045,
        });
    }
    const down = () => {
        tween(face).stop();
        tween(face)
            .to(0.06, { position: new Vec3(0, -6, 0), scale: new Vec3(0.97, 0.97, 1) })
            .start();
    };
    const up = () => {
        tween(face).stop();
        tween(face)
            .to(0.22, { position: new Vec3(0, 0, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    };
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        e.propagationStopped = true;
        down();
    });
    n.on(Node.EventType.TOUCH_CANCEL, up);
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        up();
        cb();
    });
    return n;
}

/** Swap a button's face sprite + label surface colour (e.g. blue -> red). */
export function setButtonVariant(n: Node, variant: BtnVariant): void {
    const face = n.getChildByName('Face');
    const bg = face?.getChildByName('Bg')?.getComponentInChildren(Sprite);
    const f = spriteFrame(`btn_${variant}`);
    if (bg && f) bg.spriteFrame = f;
    const lbl = face?.getComponentInChildren(Label);
    if (lbl) {
        const dark = SURFACE_DARK[variant];
        const ol = lbl.getComponent(LabelOutline);
        const sh = lbl.getComponent(LabelShadow);
        if (ol) ol.color = dark;
        if (sh) sh.color = dark;
    }
}

/** Full-screen translucent blocker with a centered wooden panel sprite. */
export function makePopup(parent: Node, w: number, h: number): { root: Node; panel: Node } {
    const ch = coverH();
    const root = makeNode('Popup', parent, 0, 0, DESIGN_W, ch);
    const g = root.addComponent(Graphics);
    g.fillColor = new Color(0x3a, 0x2a, 0x1c, 158); // warm dark brown 62%
    g.fillRect(-DESIGN_W / 2, -ch / 2, DESIGN_W, ch);
    // Block taps beneath the popup.
    root.addComponent(BlockInputEvents);
    const panel = makeNode('Panel', root, 0, 0, w, h);
    makeSprite(panel, 'PanelBg', 'panel', w, h, Sprite.Type.SLICED);
    return { root, panel };
}
