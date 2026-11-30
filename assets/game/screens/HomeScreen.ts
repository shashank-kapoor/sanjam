import { Color, EventTouch, Graphics, Label, Mask, Node, Sprite, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { framedArt } from '../art';
import { makeCarNode, type CarParts } from '../CarView';
import { Spring } from '../motion';
import { makeSprite, spriteFrame } from '../sprites';
import {
    BtnVariant, DESIGN_W, coverH, makeButton, makeGameLabel, makeNode, setButtonVariant,
} from '../ui';
import type { AppCtx, Screen } from './ctx';
import {
    btn, coinsPill, iconButton, iconSprite, livesPill, makeTile, onTick, priceTag,
    ribbonAt,
} from '../widgets';
import { showDailyPopup, showLivesPopup, showSettingsPopup } from './popups';

const ROAD_BG = new Color(0xd9, 0xd6, 0xcf, 255);
const ROAD_EDGE = new Color(0xc9, 0xc6, 0xc0, 255);
const DASH = new Color(0xff, 0xff, 0xff, 200);
const CAR_COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'pink'];

interface AmbientCar { parts: CarParts; x: number; v: number; w: number }

export class HomeScreen implements Screen {
    readonly node: Node;
    private readonly ctx: AppCtx;
    private readonly coins: ReturnType<typeof coinsPill>;
    private readonly lives: ReturnType<typeof livesPill>;
    private readonly heroHost: Node;
    private readonly playBtn: Node;
    private readonly playLabel: Label;
    private readonly backdrop: Node;
    private readonly tiles: {
        gift: ReturnType<typeof makeTile>;
        daily: ReturnType<typeof makeTile>;
        gallery: ReturnType<typeof makeTile>;
        levels: ReturnType<typeof makeTile>;
    };
    private readonly wmSpring = new Spring(0, 12, 0.5);
    private entranceDone = false;
    private heroId = -1;
    private readonly cars: AmbientCar[] = [];
    private readonly roadG: Graphics;
    private dashPhase = 0;
    private t = 0;
    private cover = 0;
    private badgeT = 0;

    constructor(ctx: AppCtx, parent: Node) {
        this.ctx = ctx;
        this.node = makeNode('Home', parent, 0, 0, DESIGN_W, 1920);

        // scene backdrop (sand field continuing below the park band)
        this.cover = coverH();
        this.backdrop = makeNode('Backdrop', this.node, 0, this.cover / 2 - 1300, DESIGN_W, 2600);
        makeSprite(this.backdrop, 'Bg', 'backdrop_home', DESIGN_W, 2600);

        // top bar
        this.lives = livesPill(this.node, -330, 880, ctx.meta, () => showLivesPopup(ctx));
        this.coins = coinsPill(this.node, -60, 880, 270);
        const gear = iconButton(this.node, 'BtnGear', 104, 'icon_gear', () => showSettingsPopup(ctx));
        gear.node.setPosition(DESIGN_W / 2 - 80, 880, 0);

        // wordmark (drops in once per launch, then bobs gently)
        const wm = makeSprite(this.node, 'Wordmark', 'wordmark', 760, 242);
        wm.node.setPosition(0, 690, 0);
        this.wmSpring.v = 160;

        // hero: framed art of the next level, ledge, ribbon label, tap = play
        this.heroHost = makeNode('Hero', this.node, 0, 230, 840, 640);
        this.heroHost.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            this.play();
        });

        // road strip with ambient traffic
        const road = makeNode('Road', this.node, 0, -190, DESIGN_W, 150);
        this.roadG = road.addComponent(Graphics);
        const roadCars = makeNode('Cars', road, 0, 0, DESIGN_W, 150);
        const cell = 72;
        const used = new Set<number>();
        const startX = [210, -140, -470]; // leader first (cars keep this order)
        for (let i = 0; i < 3; i++) {
            let ci = Math.floor(Math.random() * (CAR_COLORS.length - 1));
            while (used.has(ci)) ci = (ci + 1) % (CAR_COLORS.length - 1);
            used.add(ci);
            const len = (i % 3) + 1;
            const parts = makeCarNode(roadCars, `Amb${i}`, cell, len, CAR_COLORS[ci]);
            const w = (len * 256 + 64) * (cell / 256);
            this.cars.push({ parts, x: startX[i], v: 130 + i * 40, w });
        }
        onTick(road, (dt) => this.updateCars(dt));

        // play button: orange, idle pulse + periodic shine sweep
        const play = makeButton(this.node, 'BtnPlay', 'Play', 620, 170, 'orange', btn(() => this.play()));
        play.setPosition(0, -430, 0);
        this.playBtn = play;
        this.playLabel = play.getChildByName('Face')!.getComponentInChildren(Label)!;
        this.playLabel.fontSize = 76;
        const pface = play.getChildByName('Face')!;
        const maskNode = makeNode('ShineMask', pface, 0, 0, 620, 170);
        const mask = maskNode.addComponent(Mask);
        mask.type = Mask.Type.SPRITE_STENCIL;
        const bf = spriteFrame('btn_orange');
        if (bf) mask.spriteFrame = bf;
        const shine = makeSprite(maskNode, 'Shine', 'shine', 300, 260);
        shine.node.setPosition(-700, 0, 0);
        this.shineNode = shine.node;

        // entry tiles: illustrated icon on a card plate + label below
        const row = makeNode('Tiles', this.node, 0, -730, DESIGN_W, 266);
        const mk = (i: number) => -1.5 * 252 + i * 252;
        const gift = makeTile(row, 'TileGift', 'icon_gift', 'Gift', () => showDailyPopup(ctx));
        gift.node.setPosition(mk(0), 0, 0);
        const daily = makeTile(row, 'TileDaily', 'icon_star', 'Daily', () => {
            const id = ctx.meta.challengeLevelId();
            if (id >= 1) ctx.play(id, 'daily');
        });
        daily.node.setPosition(mk(1), 0, 0);
        const gal = makeTile(row, 'TileGallery', 'icon_gallery', 'Gallery', () => ctx.go('gallery'));
        gal.node.setPosition(mk(2), 0, 0);
        const lv = makeTile(row, 'TileLevels', 'icon_levels', 'Levels', () => ctx.go('levels'));
        lv.node.setPosition(mk(3), 0, 0);
        this.tiles = { gift, daily, gallery: gal, levels: lv };

        // entrance: hero scale-in, play pop, tiles rise staggered (input live)
        this.heroHost.setScale(0.92, 0.92, 1);
        this.heroHost.addComponent(UIOpacity).opacity = 0;
        play.setScale(0.6, 0.6, 1);
        const pop = play.addComponent(UIOpacity);
        pop.opacity = 0;
        tween(this.heroHost).delay(0.1).to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        tween(this.heroHost.getComponent(UIOpacity)!).delay(0.1).to(0.2, { opacity: 255 }).start();
        tween(play).delay(0.24).to(0.26, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        tween(pop).delay(0.24).to(0.16, { opacity: 255 }).start();
        [gift, daily, gal, lv].forEach((tile, i) => {
            const n = tile.node;
            const y = n.position.y;
            n.setPosition(n.position.x, y - 36, 0);
            const o = n.addComponent(UIOpacity);
            o.opacity = 0;
            tween(n).delay(0.3 + i * 0.06).to(0.24, { position: new Vec3(n.position.x, y, 0) }, { easing: 'quadOut' }).start();
            tween(o).delay(0.3 + i * 0.06).to(0.2, { opacity: 255 }).start();
        });

        this.refresh();
    }

    private play(): void {
        this.ctx.play(this.ctx.meta.save.unlocked, 'normal');
    }

    refresh(): void {
        const { meta } = this.ctx;
        this.coins.setCoins(meta.save.coins, true);
        this.lives.refresh();
        this.tiles.gift.setBadge(meta.dailyAvailable());
        // daily tile: coin+100 tag, or the check disc once the challenge is done
        const done = meta.challengeDone();
        this.tiles.daily.tagHost.destroyAllChildren();
        const dsf = spriteFrame(done ? 'icon_check' : 'icon_star');
        if (dsf) this.tiles.daily.iconSprite.spriteFrame = dsf;
        if (done) {
            iconSprite(this.tiles.daily.tagHost, 'icon_check', 56);
        } else {
            priceTag(this.tiles.daily.tagHost, 128, 'icon_coin', '100');
        }
        this.tiles.gallery.tagHost.destroyAllChildren();
        priceTag(this.tiles.gallery.tagHost, 128, null, `${meta.save.completed.length}/${this.ctx.levels.length}`);

        // play button state
        const noLives = !meta.canPlay();
        this.playLabel.string = noLives ? 'No lives' : 'Play';
        setButtonVariant(this.playBtn, (noLives ? 'grey' : 'orange') as BtnVariant);

        // hero art for the next level
        const id = Math.min(meta.save.unlocked, this.ctx.levels.length);
        if (id !== this.heroId) {
            this.heroId = id;
            this.heroHost.destroyAllChildren();
            const spec = this.ctx.levels.find(l => l.id === id) ?? this.ctx.levels[id - 1];
            const art = framedArt(this.heroHost, spec.picture, 700, 'HeroArt');
            art.setPosition(0, 20, 0);
            // easel ledge
            const ledge = makeNode('Ledge', this.heroHost, 0, -300, 460, 40);
            const lg = ledge.addComponent(Graphics);
            lg.fillColor = new Color(0x6b, 0x4a, 0x28, 255);
            lg.roundRect(-240, -16, 480, 30, 14);
            lg.fill();
            lg.fillColor = new Color(0xa3, 0x74, 0x3f, 255);
            lg.roundRect(-236, -12, 472, 26, 12);
            lg.fill();
            lg.fillColor = new Color(0xd9, 0xb3, 0x80, 255);
            lg.roundRect(-230, 8, 460, 8, 4);
            lg.fill();
            // level ribbon overlapping the frame's bottom edge
            ribbonAt(this.heroHost, `Level ${id}`, 'orange', 0, -316);
        }
    }

    /** Traffic: cars keep order with a min gap; the fast ones tailgate. */
    private updateCars(dt: number): void {
        this.dashPhase = (this.dashPhase + dt * 60) % 86;
        const g = this.roadG;
        g.clear();
        g.fillColor = ROAD_BG;
        g.roundRect(-DESIGN_W / 2, -60, DESIGN_W, 120, 14);
        g.fill();
        g.fillColor = ROAD_EDGE;
        g.roundRect(-DESIGN_W / 2, -60, DESIGN_W, 8, 4);
        g.fill();
        g.roundRect(-DESIGN_W / 2, 52, DESIGN_W, 8, 4);
        g.fill();
        g.fillColor = DASH;
        for (let x = -DESIGN_W / 2 + this.dashPhase - 86; x < DESIGN_W / 2; x += 86) {
            g.fillRect(x, -4, 46, 8);
        }
        const gap = 60;
        for (const c of this.cars) c.x += c.v * dt;
        // a car that fully exited re-joins behind the last car
        for (let i = 0; i < this.cars.length; i++) {
            const c = this.cars[i];
            if (c.x - c.w / 2 > DESIGN_W / 2 + 60) {
                this.cars.splice(i, 1);
                i--;
                const last = this.cars[this.cars.length - 1];
                c.x = last ? last.x - last.w / 2 - gap - c.w / 2 : -DESIGN_W / 2 - 120;
                this.cars.push(c);
            }
        }
        // tailgate: each car stays behind the one ahead (cars[0] leads)
        for (let i = 1; i < this.cars.length; i++) {
            const ahead = this.cars[i - 1], c = this.cars[i];
            const maxX = ahead.x - ahead.w / 2 - gap - c.w / 2;
            if (c.x > maxX) c.x = maxX;
        }
        for (const c of this.cars) c.parts.node.setPosition(c.x, -2, 0);
    }

    private shineNode: Node | null = null;
    private shineT = 0;

    update(dt: number): void {
        this.t += dt;
        this.lives.refresh();
        // backdrop stays top-anchored to the visible area
        const ch = coverH();
        if (ch !== this.cover) {
            this.cover = ch;
            this.backdrop.setPosition(0, ch / 2 - 1300, 0);
        }
        const wm = this.node.getChildByName('Wordmark')!;
        if (!this.entranceDone) {
            const y = this.wmSpring.step(dt);
            wm.setPosition(0, 690 + y, 0);
            if (this.wmSpring.settled) this.entranceDone = true;
        } else {
            // gentle idle bob after the drop-in
            wm.setPosition(0, 690 + 6 * Math.sin(this.t * Math.PI * 2 / 3), 0);
        }
        // play button idle pulse + shine sweep every ~3.5 s (after entrance)
        if (this.playBtn && this.t > 0.9) {
            const s = 1 + 0.035 * (0.5 + 0.5 * Math.sin(this.t * Math.PI * 2 / 1.6));
            this.playBtn.setScale(s, s, 1);
        }
        if (this.shineNode) {
            this.shineT = (this.shineT + dt) % 3.5;
            const k = this.shineT / 0.7; // sweep takes 0.7 s
            if (k <= 1) this.shineNode.setPosition(-700 + 1400 * k, 0, 0);
        }
        // gift badge wiggle
        const b = this.tiles.gift.badge;
        if (b.active) {
            this.badgeT = (this.badgeT + dt) % 2.4;
            const w = this.badgeT < 0.4 ? Math.sin(this.badgeT / 0.4 * Math.PI * 4) * 8 : 0;
            b.angle = w;
        }
    }
}
