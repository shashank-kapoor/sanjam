import { EventTouch, Node, Sprite } from 'cc';
import { makeSprite } from '../sprites';
import {
    DEBUG, DESIGN_W, coverH, makeGameLabel, makeNode,
} from '../ui';
import type { AppCtx, Screen } from './ctx';
import {
    btn, coinsPill, iconButton, iconSprite, onTick, toast,
} from '../widgets';

const PER_PAGE = 20;

export class LevelsScreen implements Screen {
    readonly node: Node;
    private readonly ctx: AppCtx;
    private readonly coins: ReturnType<typeof coinsPill>;
    private readonly gridHost: Node;
    private readonly backdrop: Node;
    private cover = 0;
    private page = 0;

    constructor(ctx: AppCtx, parent: Node) {
        this.ctx = ctx;
        this.node = makeNode('Levels', parent, 0, 0, DESIGN_W, 1920);

        this.cover = coverH();
        this.backdrop = makeNode('Backdrop', this.node, 0, this.cover / 2 - 1300, DESIGN_W, 2600);
        makeSprite(this.backdrop, 'Bg', 'backdrop_home', DESIGN_W, 2600);

        // header: home button left, title centred on the screen axis
        const home = iconButton(this.node, 'BtnHome', 104, 'icon_home', () => ctx.go('home'));
        home.node.setPosition(-DESIGN_W / 2 + 80, 880, 0);
        makeGameLabel(this.node, 'Levels', 54, { surface: 'backdrop', y: 880, name: 'Title' });
        this.coins = coinsPill(this.node, 330, 880, 270);

        this.gridHost = makeNode('Grid', this.node, 0, 110, 1040, 1240);
        const prev = iconButton(this.node, 'BtnPrev', 110, 'icon_chev_left', () => {
            this.page = (this.page - 1 + this.pages) % this.pages;
            this.drawGrid();
        });
        prev.node.setPosition(-300, -720, 0);
        this.pageLbl = makeGameLabel(this.node, '', 34, { surface: 'backdrop', y: -720, name: 'Page' });
        const next = iconButton(this.node, 'BtnNext', 110, 'icon_chev_right', () => {
            this.page = (this.page + 1) % this.pages;
            this.drawGrid();
        });
        next.node.setPosition(300, -720, 0);
        this.drawGrid();
    }

    private readonly pageLbl: ReturnType<typeof makeGameLabel>;

    private get pages(): number {
        return Math.max(1, Math.ceil(this.ctx.levels.length / PER_PAGE));
    }

    refresh(): void {
        this.coins.setCoins(this.ctx.meta.save.coins, true);
        this.drawGrid();
    }

    update(): void {
        const ch = coverH();
        if (ch !== this.cover) {
            this.cover = ch;
            this.backdrop.setPosition(0, ch / 2 - 1300, 0);
        }
    }

    private drawGrid(): void {
        const { meta, levels } = this.ctx;
        this.gridHost.destroyAllChildren();
        this.pageLbl.string = `Page ${this.page + 1} / ${this.pages}`;
        const cols = 4, rows = 5, cw = 240, ch = 210, gx = 26, gy = 30;
        const gridW = cols * cw + (cols - 1) * gx;
        const gridH = rows * ch + (rows - 1) * gy;
        for (let i = 0; i < PER_PAGE; i++) {
            const idx = this.page * PER_PAGE + i;
            if (idx >= levels.length) break;
            const lv = levels[idx];
            const col = i % cols, row = Math.floor(i / cols);
            const x = -gridW / 2 + cw / 2 + col * (cw + gx);
            const y = gridH / 2 - ch / 2 - row * (ch + gy);
            const cell = makeNode(`Cell${lv.id}`, this.gridHost, x, y, cw, ch);
            const done = meta.isCompleted(lv.id);
            const playable = DEBUG ? true : meta.isPlayable(lv.id);
            const isNext = lv.id === meta.save.unlocked;
            const face = isNext ? 'btn_orange' : playable ? 'btn_green' : 'btn_grey';
            makeSprite(cell, 'Bg', face, cw, ch, Sprite.Type.SLICED);
            if (!playable) {
                iconSprite(cell, 'icon_lock', 72).node.setPosition(0, 8, 0);
                makeGameLabel(cell, `${lv.id}`, 30, { surface: 'grey', y: -62 });
            } else {
                makeGameLabel(cell, `${lv.id}`, 62, { surface: isNext ? 'orange' : 'green', y: isNext || !done ? 0 : 12, name: 'N' });
                if (done) {
                    iconSprite(cell, 'icon_check', 46).node.setPosition(0, -56, 0);
                }
                if (isNext) {
                    // gentle bounce on the next-level cell
                    const s = { v: 1 };
                    onTick(cell, (dt) => {
                        s.v += dt;
                        const k = 1 + 0.045 * Math.sin(s.v * Math.PI * 2 / 1.6);
                        cell.setScale(k, k, 1);
                    });
                }
            }
            cell.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                if (!playable) {
                    toast(`Finish level ${meta.save.unlocked} first`);
                    return;
                }
                btn(() => this.ctx.play(lv.id, 'normal'))();
            });
        }
    }
}
