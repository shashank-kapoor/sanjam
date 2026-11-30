import { EventTouch, Node, Sprite, SpriteFrame } from 'cc';
import { ALBUM_NAMES, ALBUM_SIZE } from '../../meta/Economy';
import { Picture } from '../../core/Picture';
import type { LevelSpec } from '../../core/types';
import { artFrame } from '../art';
import { drawFullArt } from '../PictureView';
import { makeSprite } from '../sprites';
import {
    DESIGN_W, TXT, TXT_SOFT, coverH, makeButton, makeGameLabel, makeLabel, makeNode,
} from '../ui';
import type { AppCtx, Screen } from './ctx';
import { btn, iconButton, iconSprite, popupClose, ribbonAt, ribbonTitle } from '../widgets';

export class GalleryScreen implements Screen {
    readonly node: Node;
    private readonly ctx: AppCtx;
    private readonly gridHost: Node;
    private readonly albumRib: ReturnType<typeof ribbonAt>;
    private readonly totalLbl: ReturnType<typeof makeGameLabel>;
    private readonly pageLbl: ReturnType<typeof makeGameLabel>;
    private readonly backdrop: Node;
    private cover = 0;
    private page = 0;
    private readonly cache = new Map<number, SpriteFrame>();

    constructor(ctx: AppCtx, parent: Node) {
        this.ctx = ctx;
        this.node = makeNode('Gallery', parent, 0, 0, DESIGN_W, 1920);

        this.cover = coverH();
        this.backdrop = makeNode('Backdrop', this.node, 0, this.cover / 2 - 1300, DESIGN_W, 2600);
        makeSprite(this.backdrop, 'Bg', 'backdrop_home', DESIGN_W, 2600);

        const home = iconButton(this.node, 'BtnHome', 104, 'icon_home', () => ctx.go('home'));
        home.node.setPosition(-DESIGN_W / 2 + 80, 880, 0);
        this.albumRib = ribbonAt(this.node, '', 'blue', 0, 886, 520);
        this.totalLbl = makeGameLabel(this.node, '', 28, { surface: 'backdrop', y: 818, name: 'Total' });

        this.gridHost = makeNode('Grid', this.node, 0, 60, DESIGN_W, 1340);
        const prev = iconButton(this.node, 'BtnPrev', 110, 'icon_chev_left', () => {
            this.page = (this.page - 1 + this.pages) % this.pages;
            this.draw();
        });
        prev.node.setPosition(-300, -720, 0);
        this.pageLbl = makeGameLabel(this.node, '', 34, { surface: 'backdrop', y: -720, name: 'Page' });
        const next = iconButton(this.node, 'BtnNext', 110, 'icon_chev_right', () => {
            this.page = (this.page + 1) % this.pages;
            this.draw();
        });
        next.node.setPosition(300, -720, 0);
        this.draw();
    }

    private get pages(): number {
        return Math.ceil(this.ctx.levels.length / ALBUM_SIZE);
    }

    refresh(): void {
        this.draw();
    }

    update(): void {
        const ch = coverH();
        if (ch !== this.cover) {
            this.cover = ch;
            this.backdrop.setPosition(0, ch / 2 - 1300, 0);
        }
    }

    private draw(): void {
        const { meta, levels } = this.ctx;
        this.gridHost.destroyAllChildren();
        const done = meta.save.completed.length;
        this.totalLbl.string = `${done}/${levels.length}`;
        this.pageLbl.string = `Page ${this.page + 1} / ${this.pages}`;

        const albumName = ALBUM_NAMES[this.page] ?? `Album ${this.page + 1}`;
        const start = this.page * ALBUM_SIZE;
        const albumLevels = levels.slice(start, start + ALBUM_SIZE);
        const k = albumLevels.filter(l => meta.isCompleted(l.id)).length;
        this.albumRib.label.string = `${albumName}  ${k}/${albumLevels.length}`;

        // 2 cols x 5 rows of framed thumbnails
        const cw = 480, ch = 250, gx = 40, gy = 30;
        const gridW = 2 * cw + gx;
        const gridH = 5 * ch + 4 * gy;
        albumLevels.forEach((lv, i) => {
            const col = i % 2, row = Math.floor(i / 2);
            const x = -gridW / 2 + cw / 2 + col * (cw + gx);
            const y = gridH / 2 - ch / 2 - row * (ch + gy);
            const cell = makeNode(`Cell${lv.id}`, this.gridHost, x, y, cw, ch);
            const unlocked = meta.isCompleted(lv.id);
            if (unlocked) {
                let sf = this.cache.get(lv.id);
                if (!sf) {
                    sf = artFrame(lv.picture, 120);
                    this.cache.set(lv.id, sf);
                }
                const aspect = sf.originalSize.height / sf.originalSize.width;
                let w = cw - 30;
                let h = w * aspect;
                if (h > ch - 30) { h = ch - 30; w = h / aspect; }
                const n = makeNode('Thumb', cell, 0, 0, w + 24, h + 24);
                makeSprite(n, 'Frame', 'wood_frame', w + 24, h + 24, Sprite.Type.SLICED);
                const img = makeNode('Img', n, 0, 0, w, h);
                const sp = img.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.spriteFrame = sf;
                cell.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                    e.propagationStopped = true;
                    btn(() => this.view(lv))();
                });
            } else {
                makeSprite(cell, 'CardBg', 'card', cw - 30, ch - 30, Sprite.Type.SLICED);
                iconSprite(cell, 'icon_lock', 76).node.setPosition(0, 8, 0);
                makeLabel(cell, `Level ${lv.id}`, 30, TXT_SOFT, 0, -74);
            }
        });
    }

    /** Full-size artwork popup with a Replay button. */
    private view(lv: LevelSpec): void {
        const PH = 1000;
        const panel = this.ctx.popups.open(880, PH);
        if (!panel) return;
        ribbonTitle(panel, `Level ${lv.id}`, 'orange');
        popupClose(panel, this.ctx.popups);
        const pic = Picture.fromSpec(lv.picture);
        const art = drawFullArt(panel, pic, 600);
        art.setPosition(0, PH / 2 - 385, 0);
        const r = makeButton(panel, 'BtnReplay', 'Replay', 380, 132, 'green', btn(() => {
            this.ctx.popups.close();
            this.ctx.play(lv.id, 'normal');
        }));
        r.setPosition(0, PH / 2 - 791, 0);
    }
}
