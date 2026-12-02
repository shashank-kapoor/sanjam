import { ImageAsset, Node, resources, Sprite, SpriteFrame, Texture2D, TTFFont, UITransform } from 'cc';
import { makeNode } from './ui';

const frames = new Map<string, SpriteFrame>();

const CAR_HEADS = ['r', 'u', 'd', 'ur', 'dr', 'ul', 'dl', 'l'];
const CAR_LAYERS = ['shadow', 'under', 'body', 'detail'];

const SPRITES = [
    ...[1, 2, 3].flatMap((m) => CAR_HEADS.flatMap((h) => CAR_LAYERS.map((l) => `car_${m}_${h}_${l}`))),
    'planter', 'asphalt', 'wood_frame',
    'wordmark',
    'icon_coin', 'icon_heart', 'icon_heart_off', 'icon_gift', 'icon_star',
    'icon_gear', 'icon_pause', 'icon_home', 'icon_close', 'icon_lock',
    'icon_check', 'icon_gallery', 'icon_levels', 'icon_chev_left',
    'icon_chev_right', 'icon_sound_on', 'icon_sound_off', 'icon_retry',
    'boost_spot', 'boost_shuffle', 'boost_lift', 'boost_swap',
    // Stage-D UI kit
    'btn_orange', 'btn_green', 'btn_blue', 'btn_red', 'btn_grey',
    'btnr_orange', 'btnr_green', 'btnr_blue', 'btnr_red', 'btnr_grey',
    'panel', 'ribbon_orange', 'ribbon_red', 'ribbon_green', 'ribbon_blue',
    'pill_dark', 'pill_red', 'inset', 'card', 'card_today',
    'badge_green', 'badge_red', 'tag_price', 'dock', 'rays', 'shine',
    'backdrop_home', 'backdrop_game',
];

/** 9-slice insets [top, bottom, left, right] in texture pixels. */
const SLICES: Record<string, [number, number, number, number]> = {
    wood_frame: [44, 44, 44, 44],
    btn_orange: [124, 140, 124, 124], btn_green: [124, 140, 124, 124],
    btn_blue: [124, 140, 124, 124], btn_red: [124, 140, 124, 124],
    btn_grey: [124, 140, 124, 124],
    panel: [170, 170, 170, 170],
    ribbon_orange: [0, 0, 132, 132], ribbon_red: [0, 0, 132, 132],
    ribbon_green: [0, 0, 132, 132], ribbon_blue: [0, 0, 132, 132],
    pill_dark: [48, 48, 100, 100], pill_red: [48, 48, 100, 100],
    inset: [76, 76, 76, 76],
    card: [84, 140, 84, 84], card_today: [84, 140, 84, 84],
    tag_price: [30, 30, 80, 80],
    dock: [72, 120, 100, 100],
};

/**
 * Kit textures are authored at 2x density. Cocos draws slice borders 1:1
 * (texture px == node units), so a sliced kit sprite is placed on an inner
 * node of twice the requested size, scaled to 0.5 — corners then render at
 * the authored proportions instead of being squashed.
 */
const KIT2X = new Set(Object.keys(SLICES).filter(n => n !== 'wood_frame'));

/** Baloo 2 instances; loaded by loadFonts before any UI is built. */
export const FONTS: { bold: TTFFont | null; extra: TTFFont | null } = {
    bold: null,
    extra: null,
};

export function loadFonts(): Promise<void> {
    const one = (path: string) => new Promise<TTFFont | null>((res) => {
        resources.load(path, TTFFont, (err: Error | null, font: TTFFont) => {
            if (err || !font) {
                console.error(`failed to load font ${path}`, err);
                res(null);
                return;
            }
            res(font);
        });
    });
    return Promise.all([one('fonts/Baloo2-Bold'), one('fonts/Baloo2-ExtraBold')])
        .then(([bold, extra]) => {
            FONTS.bold = bold;
            FONTS.extra = extra;
        });
}

/** Load every sprite PNG by explicit path (loadDir returns nameless assets). */
export function loadSprites(): Promise<void> {
    return Promise.all(SPRITES.map((name) => new Promise<void>((res) => {
        resources.load(`sprites/${name}`, ImageAsset, (err: Error | null, img: ImageAsset) => {
            if (err || !img) {
                console.error(`failed to load sprite ${name}`, err);
                res();
                return;
            }
            const tex = new Texture2D();
            tex.image = img;
            const sf = new SpriteFrame();
            sf.texture = tex;
            const sl = SLICES[name];
            if (sl) {
                sf.insetTop = sl[0]; sf.insetBottom = sl[1];
                sf.insetLeft = sl[2]; sf.insetRight = sl[3];
            }
            frames.set(name, sf);
            res();
        });
    }))).then(() => undefined);
}

export function spriteFrame(name: string): SpriteFrame | null {
    return frames.get(name) ?? null;
}

/** Sprite node using a loaded frame; natural size unless w/h given (design px). */
export function makeSprite(
    parent: Node,
    name: string,
    frameName: string,
    w?: number,
    h?: number,
    type: Sprite['type'] = Sprite.Type.SIMPLE,
): { node: Node; sprite: Sprite } {
    const sf = frames.get(frameName);
    const nat = sf?.originalSize;
    const W = w ?? nat?.width ?? 16;
    const H = h ?? nat?.height ?? 16;
    const node = makeNode(name, parent, 0, 0, W, H);
    const sprite = (type === Sprite.Type.SLICED && KIT2X.has(frameName)
        ? makeNode('Inner', node, 0, 0, W * 2, H * 2)
        : node).addComponent(Sprite);
    if (sprite.node !== node) sprite.node.setScale(0.5, 0.5, 1);
    sprite.type = type;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    if (sf) sprite.spriteFrame = sf;
    else console.warn(`missing sprite frame: ${frameName}`);
    return { node, sprite };
}

/** Resize a makeSprite node (handles the 2x 'Inner' child when present). */
export function setSpriteSize(node: Node, w: number, h: number): void {
    node.getComponent(UITransform)!.setContentSize(w, h);
    const inner = node.getChildByName('Inner');
    if (inner) inner.getComponent(UITransform)!.setContentSize(w * 2, h * 2);
}
