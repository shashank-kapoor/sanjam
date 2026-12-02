import {
    _decorator, Color, Component, EventTouch, Graphics, Label,
    Node, Sprite, tween, UIOpacity, UITransform,
} from 'cc';
import { Game } from '../core/Game';
import { solve } from '../core/Solver';
import { makeRng, planShuffle } from '../core/Boosters';
import type { GameEvent, LevelSpec } from '../core/types';
import { BOOSTERS, BOOSTER_ORDER, CONTINUE_PRICE, type BoosterId } from '../meta/Economy';
import { LotView } from './LotView';
import { drawFullArt, PictureView } from './PictureView';
import { RoadView } from './RoadView';
import { Spring } from './motion';
import { Sfx } from './Sfx';
import { makeSprite, setSpriteSize, spriteFrame } from './sprites';
import {
    coverH, DEBUG, DESIGN_H, DESIGN_W, drawBackdropFill,
    INK_SOFT, TXT, TXT_SOFT, VERSION,
    makeButton, makeGameLabel, makeLabel, makeNode,
} from './ui';
import type { AppCtx, Screen } from './screens/ctx';
import {
    btn, coinBurst, coinsPill, iconButton, iconSprite, insetBox, onTick,
    PopupHost, popupClose, priceTag, ribbonAt, ribbonTitle, toast,
} from './widgets';

const { ccclass } = _decorator;

// Zone shares of the 1920 height, top to bottom (see art direction mock-up).
const Z_TOP = { h: 96, cy: 912 };       // 5%
const Z_PIC = { h: 710, cy: 509 };      // 37%
const Z_ROAD = { h: 192, cy: 58 };      // 10%
const Z_LOT = { h: 692, cy: -384 };     // 36%
const Z_BOT = { h: 230, cy: -845 };     // 12%


type Anim = (dt: number) => boolean;

interface Confetti { x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; c: Color }

const CONFETTI_COLORS = ['#D3222A', '#FF7A00', '#FFD21F', '#2E9E3F', '#2D8BE8', '#7B2FB5', '#F79AC0', '#F4ECDD'];

interface BoostBtn {
    node: Node;
    icon: Sprite;
    face: Sprite;
    faceNode: Node;
    name: Label;
    badgeHost: Node;
    op: UIOpacity;
}

/**
 * The game screen: top bar (pause, level pill, coins), picture, road, lot,
 * booster bar. Driven by AppRoot via init()/start(). Lives-gating happens
 * in AppRoot.play(); this class only reports attempts + results.
 */
@ccclass('GameRoot')
export class GameRoot extends Component implements Screen {
    private ctx: AppCtx | null = null;
    private game: Game | null = null;
    private levelId = 1;
    private mode: 'normal' | 'daily' = 'normal';
    private curLevel: LevelSpec | null = null;

    private levelPill: Label | null = null;
    private coins: ReturnType<typeof coinsPill> | null = null;
    private fpsLabel: Label | null = null;
    private fps = 0;
    private lot: LotView | null = null;
    private lotZone: Node | null = null;
    private botBar: Node | null = null;
    private road: RoadView | null = null;
    private picture: PictureView | null = null;
    private popups!: PopupHost;
    private readonly uiFx = new Set<Anim>();
    private winDelay = -1;
    private boostBtns: BoostBtn[] = [];
    private boostBtnsH = 0;
    private targetMode: 'lift' | 'swap' | null = null;
    private swapFirst: number | null = null;
    private boostLockT = 0;
    private banner: Node | null = null;
    private result: { reward: number; gifts: BoosterId[]; firstClear: boolean; lines: [string, number][] } | null = null;
    private backG: Graphics | null = null;
    private dock: Node | null = null;
    private cover = 0;

    /** Called once by AppRoot after sprites/fonts/levels are loaded. */
    init(ctx: AppCtx): void {
        this.ctx = ctx;
        this.popups = new PopupHost(this.node);
        this.node.on(Node.EventType.TOUCH_START, () => Sfx.unlock());
        this.popups.onOpenChange = (open) => {
            this.lot?.setInputEnabled(!open && !this.targetMode);
            if (open) this.cancelTargetMode();
        };
        this.buildZones();
    }

    /** Start a level (id = level id, not index). mode='daily' for the challenge. */
    playLevel(id: number, mode: 'normal' | 'daily' = 'normal'): void {
        const ctx = this.ctx;
        if (!ctx) return;
        const level = ctx.levels.find(l => l.id === id) ?? ctx.levels[0];
        if (!level) return;
        this.levelId = level.id;
        this.mode = mode;
        this.curLevel = level;
        this.popups.close();
        this.winDelay = -1;
        this.result = null;
        this.targetMode = null;
        this.swapFirst = null;
        this.hideTargetBanner();
        this.game = new Game(level);
        this.road?.clear();
        this.road?.setJammed(false);
        this.layoutLotForRows(this.game.board.h);
        this.lot?.build(this.game);
        this.lot?.unmarkAll();
        this.picture?.build(this.game.picture, Z_PIC.cy, Z_ROAD.cy + 38, Z_ROAD.cy - 77);
        this.road?.setCounter(0, this.game.roadCapacity);
        if (this.levelPill) {
            this.levelPill.string = mode === 'daily' ? 'Daily' : `Level ${level.id}`;
        }
        this.lot?.setInputEnabled(true);
        this.refreshBoostBar();
    }

    /** Screen interface: refresh meta-driven UI (coins, booster badges). */
    refresh(): void {
        const ctx = this.ctx;
        if (!ctx) return;
        this.coins?.setCoins(ctx.meta.save.coins, true);
        this.refreshBoostBar();
    }

    private get meta() { return this.ctx!.meta; }

    private buildZones(): void {
        const root = this.node;
        // warm-sand underlay + game backdrop sprite behind everything
        const back = makeNode('Backdrop', root, 0, 0, DESIGN_W, DESIGN_H);
        this.backG = back.addComponent(Graphics);
        this.cover = coverH();
        drawBackdropFill(this.backG, this.cover);
        makeSprite(back, 'Park', 'backdrop_game', DESIGN_W, DESIGN_H);

        // top bar (no fill band — pill HUD floats over the backdrop)
        const top = makeNode('TopBar', root, 0, Z_TOP.cy, DESIGN_W, Z_TOP.h);
        const pause = iconButton(top, 'BtnPause', 96, 'icon_pause', () => this.showPausePopup());
        pause.node.setPosition(-DESIGN_W / 2 + 70, 0, 0);
        const rib = ribbonAt(top, 'Level 1', 'orange', -DESIGN_W / 2 + 330, -4);
        this.levelPill = rib.label;
        this.coins = coinsPill(top, DESIGN_W / 2 - 160, 0, 280);
        if (DEBUG) {
            const fpsNode = makeNode('Fps', top, DESIGN_W / 2 - 310, -28, 220, 34);
            fpsNode.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
            this.fpsLabel = fpsNode.addComponent(Label);
            this.fpsLabel.fontSize = 22;
            this.fpsLabel.lineHeight = 26;
            this.fpsLabel.color = INK_SOFT;
            this.fpsLabel.horizontalAlign = Label.HorizontalAlign.RIGHT;
        }

        // picture zone
        const picZone = makeNode('PicZone', root, 0, Z_PIC.cy, DESIGN_W, Z_PIC.h);
        const picture = new PictureView(picZone, Z_PIC.h);
        this.picture = picture;

        // road zone
        const roadZone = makeNode('RoadZone', root, 0, Z_ROAD.cy, DESIGN_W, Z_ROAD.h);
        this.road = new RoadView(roadZone, Z_ROAD.h);
        // falling-grain strip lives inside the road node, drawn above the cars
        picture.attachFall(this.road.node, Z_ROAD.cy);
        picture.carTarget = (carId) => this.road?.visualInfo(carId) ?? null;
        this.road.pendingFor = (carId) => this.picture?.pendingFor(carId) ?? 0;
        this.road.landedFrac = (carId) => this.picture?.landedFrac(carId) ?? 0;

        // lot zone
        this.lotZone = makeNode('LotZone', root, 0, Z_LOT.cy, DESIGN_W, Z_LOT.h);
        this.lot = new LotView(this.lotZone, DESIGN_W, Z_LOT.h);
        this.lot.onTap = (carId) => this.handleTap(carId);

        // bottom bar = booster bar on a wooden dock tray (slightly wider
        // than the screen so the plank ends run off-screen)
        this.botBar = makeNode('BottomBar', root, 0, Z_BOT.cy, DESIGN_W, Z_BOT.h);
        const dock = makeNode('Dock', this.botBar, 0, -4, DESIGN_W + 20, Z_BOT.h - 12);
        makeSprite(dock, 'Bg', 'dock', DESIGN_W + 20, Z_BOT.h - 12, Sprite.Type.SLICED);
        this.dock = dock;
        this.buildBoostBar(150);
    }

    /**
     * The lot zone fills the band between the road's bottom edge and the
     * dock's top edge with >=12 px clear on both sides (kerb included).
     * Grids taller than 12 rows borrow up to 100 px from the bottom bar
     * (its buttons shrink to >= 96 px); LotView clamps the cell size so
     * the panel never overlaps either neighbour.
     */
    private layoutLotForRows(rows: number): void {
        const extra = rows > 12
            ? Math.max(0, Math.min(100, Math.ceil(rows * 52 / 0.94 - Z_LOT.h)))
            : 0;
        if (this.lotZone && this.lot) {
            const roadBot = Z_ROAD.cy - Z_ROAD.h / 2;
            // dock sprite: fixed height Z_BOT.h-12 at local y -4 inside the
            // (shrunken, slid-down) bottom bar
            const dockTop = Z_BOT.cy - extra / 2 - 4 + (Z_BOT.h - 12) / 2;
            const zh = roadBot - dockTop;
            this.lotZone.setPosition(0, (roadBot + dockTop) / 2, 0);
            this.lotZone.getComponent(UITransform)!.setContentSize(DESIGN_W, zh);
            this.lot.setZone(DESIGN_W, zh);
        }
        if (this.botBar) {
            const bh = Z_BOT.h - extra;
            this.botBar.setPosition(0, Z_BOT.cy - extra / 2, 0);
            this.botBar.getComponent(UITransform)!.setContentSize(DESIGN_W, bh);
            // icon-only when squeezed: hide the name label first
            const showName = bh * 0.62 > 110;
            const btnH = Math.max(96, Math.min(140, bh * 0.72));
            this.boostBtnsH = btnH;
            this.boostBtns.forEach((b, i) => this.layoutBoostBtn(b, i, btnH, showName));
        }
    }

    private buildBoostBar(btnH: number): void {
        const bot = this.botBar!;
        this.boostBtns = BOOSTER_ORDER.map((b, i) => {
            const n = makeNode(`Boost_${b}`, bot, 0, 0, 248, btnH);
            const def = BOOSTERS[b];
            const face = makeSprite(n, 'Bg', 'btn_blue', 248, btnH, Sprite.Type.SLICED);
            const ic = iconSprite(n, `boost_${b}`, 76);
            ic.node.setPosition(0, 26, 0);
            const name = makeGameLabel(n, def.name, 26, { surface: 'blue', y: -44, name: 'BName' });
            const badgeHost = makeNode('Badge', n, 84, 64, 96, 56);
            const op = n.addComponent(UIOpacity);
            const bb: BoostBtn = {
                node: n, icon: ic.sprite, face: face.sprite, faceNode: face.node,
                name, badgeHost, op,
            };
            n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                this.useBooster(b);
            });
            this.layoutBoostBtn(bb, i, btnH, true);
            return bb;
        });
        this.refreshBoostBar();
    }

    private layoutBoostBtn(b: BoostBtn, i: number, h: number, showName: boolean): void {
        const n = b.node;
        n.getComponent(UITransform)!.setContentSize(248, h);
        setSpriteSize(b.faceNode, 248, h);
        b.name.node.active = showName;
        // btn_ face spans +0.381h..-0.294h; dock inner-face centre sits ~+8
        // above the bar centre -> centre the button face on it.
        const faceTop = h * 0.381, faceBot = -h * 0.294, faceMid = h * 0.0435;
        const isz = showName ? 62 : 68;
        b.icon.node.setScale(isz / 76, isz / 76, 1);
        b.icon.node.setPosition(0, showName ? faceTop - 8 - isz / 2 : faceMid, 0);
        b.name.node.setPosition(0, faceBot + 17, 0);
        // badge/tag straddles the face's top-right corner, clear of the icon
        b.badgeHost.setPosition(88, faceTop - 4, 0);
        const x = -526 + 124 + i * (248 + 20);
        n.setPosition(x, 8 - faceMid, 0);
    }

    /** Badge: count >0 shows badge_green; 0 shows tag_price; locked -> grey+lock. */
    private refreshBoostBar(): void {
        const ctx = this.ctx;
        if (!ctx) return;
        this.boostBtns.forEach((b, i) => {
            const id = BOOSTER_ORDER[i];
            const def = BOOSTERS[id];
            const unlocked = ctx.meta.isUnlocked(id);
            b.op.opacity = unlocked ? 255 : 170;
            const sf = spriteFrame(unlocked ? 'btn_blue' : 'btn_grey');
            if (sf) b.face.spriteFrame = sf;
            const bh = b.badgeHost;
            for (const c of [...bh.children]) c.destroy();
            if (!unlocked) {
                const tag = makeNode('LockTag', bh, -36, 0, 152, 56);
                makeSprite(tag, 'Bg', 'tag_price', 152, 56, Sprite.Type.SLICED);
                iconSprite(tag, 'icon_lock', 34).node.setPosition(-44, 0, 0);
                makeGameLabel(tag, `Lv ${def.unlockLevel}`, 26, { surface: 'dark', x: 10, name: 'BL' });
            } else {
                const count = ctx.meta.boosterCount(id);
                if (count > 0) {
                    const bd = makeNode('Count', bh, 0, 0, 62, 62);
                    makeSprite(bd, 'Bg', 'badge_green', 62, 62);
                    makeGameLabel(bd, `${count}`, 32, { surface: 'green', name: 'BL' });
                } else {
                    const t = priceTag(bh, 104, 'icon_coin', `${def.price}`, 30);
                    t.setPosition(-4, 0, 0);
                }
            }
        });
    }

    /** Booster flow: canUse -> action -> consume on success. */
    private useBooster(id: BoosterId): void {
        const ctx = this.ctx;
        const game = this.game;
        if (!ctx || !game || game.status !== 'playing') return;
        const now = performance.now();
        if (now < this.boostLockT) return;
        const def = BOOSTERS[id];
        if (!ctx.meta.isUnlocked(id)) {
            toast(`Unlocks at level ${def.unlockLevel}`, this.node);
            return;
        }
        if (!ctx.meta.canUseBooster(id)) {
            toast('Not enough coins', this.node);
            return;
        }
        switch (id) {
            case 'spot': {
                if (!game.addRoadSpot()) {
                    toast('Already used this level', this.node);
                    return;
                }
                this.boostLockT = now + 400;
                ctx.meta.consumeBooster(id);
                this.road?.setCounter(game.spotsHeld, game.roadCapacity);
                Sfx.exit();
                break;
            }
            case 'shuffle': {
                const plan = planShuffle(game, makeRng(Date.now() >>> 0));
                if (!plan) {
                    toast("Can't shuffle right now", this.node);
                    return;
                }
                game.applyRecolor(plan.assign);
                this.boostLockT = now + 400;
                ctx.meta.consumeBooster(id);
                const ids = plan.assign.map(a => a.id);
                this.lot?.retint(ids);
                this.lot?.popCars(ids);
                Sfx.exit();
                break;
            }
            case 'lift': {
                if (game.spotsHeld >= game.roadCapacity) {
                    toast('Road is full', this.node);
                    return;
                }
                this.enterTargetMode('lift');
                break;
            }
            case 'swap': {
                this.enterTargetMode('swap');
                break;
            }
        }
        this.refreshBoostBar();
    }

    private enterTargetMode(mode: 'lift' | 'swap'): void {
        this.targetMode = mode;
        this.swapFirst = null;
        this.lot?.unmarkAll();
        this.lot?.setInputEnabled(true); // stays tappable, taps rerouted
        this.showTargetBanner(mode);
    }

    /**
     * The target-mode banner replaces the booster bar inside the bottom-bar
     * zone (works in the shrunken tall-lot layout too).
     */
    private showTargetBanner(mode: 'lift' | 'swap'): void {
        this.hideTargetBanner();
        this.boostBtns.forEach(b => { b.node.active = false; });
        if (this.dock) this.dock.active = false;
        const h = Math.max(96, this.boostBtnsH);
        const w = DESIGN_W - 80;
        const b = makeNode('TargetBanner', this.botBar!, 0, 0, w, h);
        makeSprite(b, 'Bg', 'pill_dark', w, h, Sprite.Type.SLICED);
        makeGameLabel(b,
            mode === 'lift' ? 'Tap a car to lift' : 'Tap two cars to swap colours',
            40, { surface: 'dark', x: -70, name: 'B' });
        const x = iconButton(b, 'BtnCancel', 96, 'icon_close', () => this.cancelTargetMode(), { variant: 'red' });
        x.node.setPosition(w / 2 - 70, 0, 0);
        this.banner = b;
    }

    private hideTargetBanner(): void {
        this.banner?.destroy();
        this.banner = null;
        this.boostBtns.forEach(b => { b.node.active = true; });
        if (this.dock) this.dock.active = true;
    }

    private cancelTargetMode(): void {
        this.targetMode = null;
        this.swapFirst = null;
        this.lot?.unmarkAll();
        this.hideTargetBanner();
    }

    /** Route a lot tap through target mode or the normal exit flow. */
    private handleTap(carId: number): void {
        const game = this.game;
        const ctx = this.ctx;
        if (!game || !ctx) return;
        Sfx.unlock();
        if (this.targetMode) {
            this.handleTargetTap(carId);
            return;
        }
        const res = game.tap(carId);
        const car = game.cars[carId];
        if (res.kind !== 'ignored') Sfx.tap();
        switch (res.kind) {
            case 'bump':
                Sfx.bump();
                this.lot?.bump(car, res.cells, res.blockerId);
                break;
            case 'noRoom':
                Sfx.noRoom();
                this.lot?.noRoom(car);
                this.road?.flash();
                break;
            case 'exit':
                Sfx.exit();
                this.lot?.exit(car);
                break;
            default:
                break;
        }
        this.road?.setCounter(game.spotsHeld, game.roadCapacity);
    }

    private handleTargetTap(carId: number): void {
        const game = this.game!;
        const ctx = this.ctx!;
        const car = game.cars[carId];
        if (!car || car.state !== 'parked') return;
        if (this.targetMode === 'lift') {
            if (!ctx.meta.canUseBooster('lift')) {
                toast('Not enough coins', this.node);
                this.cancelTargetMode();
                return;
            }
            if (!game.lift(carId)) return;
            ctx.meta.consumeBooster('lift');
            this.boostLockT = performance.now() + 400;
            this.lot?.lift(car);
            Sfx.exit();
            this.cancelTargetMode();
            this.road?.setCounter(game.spotsHeld, game.roadCapacity);
            this.refreshBoostBar();
        } else if (this.targetMode === 'swap') {
            if (this.swapFirst === null) {
                this.swapFirst = carId;
                this.lot?.mark(carId);
                return;
            }
            const a = this.swapFirst;
            if (a === carId) {
                this.lot?.unmarkAll();
                this.swapFirst = null;
                return;
            }
            const other = game.cars[carId];
            if (!other || other.state !== 'parked') return;
            if (game.cars[a].len !== other.len) {
                toast('Pick two cars of the same size', this.node);
                return;
            }
            if (game.cars[a].color === other.color) {
                toast('Pick a different colour', this.node);
                return;
            }
            if (!ctx.meta.canUseBooster('swap')) {
                toast('Not enough coins', this.node);
                this.cancelTargetMode();
                return;
            }
            if (!game.swapColors(a, carId)) {
                this.cancelTargetMode();
                return;
            }
            ctx.meta.consumeBooster('swap');
            this.boostLockT = performance.now() + 400;
            this.cancelTargetMode();
            this.lot?.retint([a, carId]);
            this.lot?.popCars([a, carId]);
            Sfx.exit();
            this.refreshBoostBar();
        }
    }

    /** Attempt counts as started once any car left 'parked' or a booster ran. */
    private get attemptStarted(): boolean {
        const g = this.game;
        return !!g && (g.mutated || g.cars.some(c => c.state !== 'parked'));
    }

    private handleEvents(events: GameEvent[]): void {
        const game = this.game;
        if (!game) return;
        for (const e of events) {
            switch (e.type) {
                case 'joined':
                    this.lot?.hide(e.carId);
                    this.road?.spawn(game.cars[e.carId]);
                    break;
                case 'collect':
                    this.picture?.onCollect(e.col, e.count, e.carId);
                    break;
                case 'carDone':
                    Sfx.carFull();
                    this.road?.holdDone(e.carId);
                    break;
                case 'colorDone':
                    break;
                case 'win':
                    this.winDelay = 0; // starts the drained-gate wait
                    break;
                case 'jam':
                    Sfx.jam();
                    this.road?.flash();
                    this.road?.setJammed(true);
                    this.cancelTargetMode();
                    this.showJamPopup();
                    break;
            }
        }
        this.road?.setCounter(game.spotsHeld, game.roadCapacity);
    }

    private spawnConfetti(): void {
        const host = this.popups.panelNode;
        if (!host || !host.parent) return;
        const n = makeNode('Confetti', host.parent, 0, 0, 8, 8);
        const g = n.addComponent(Graphics);
        const parts: Confetti[] = [];
        for (let i = 0; i < 70; i++) {
            const c = new Color();
            Color.fromHEX(c, CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
            parts.push({
                x: (Math.random() - 0.5) * DESIGN_W * 0.9,
                y: 960 + Math.random() * 300,
                vx: (Math.random() - 0.5) * 160,
                vy: -40 - Math.random() * 120,
                rot: Math.random() * 6.28,
                vr: (Math.random() - 0.5) * 9,
                w: 10 + Math.random() * 10,
                h: 16 + Math.random() * 14,
                c,
            });
        }
        let t = 0;
        this.uiFx.add((dt) => {
            t += dt;
            if (t > 3 || !n.isValid) { if (n.isValid) n.destroy(); return true; }
            g.clear();
            for (const p of parts) {
                p.vy -= 620 * dt;
                p.vy = Math.max(p.vy, -520);
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.rot += p.vr * dt;
                if (p.y < -1000) continue;
                const a = t > 2.4 ? Math.round(255 * (3 - t) / 0.6) : 255;
                g.fillColor = new Color(p.c.r, p.c.g, p.c.b, Math.max(0, a));
                const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
                const w2 = p.w / 2, h2 = p.h / 2;
                g.moveTo(p.x - w2 * cos - h2 * sin, p.y - w2 * sin + h2 * cos);
                g.lineTo(p.x + w2 * cos - h2 * sin, p.y + w2 * sin + h2 * cos);
                g.lineTo(p.x + w2 * cos + h2 * sin, p.y + w2 * sin - h2 * cos);
                g.lineTo(p.x - w2 * cos + h2 * sin, p.y - w2 * sin - h2 * cos);
                g.close();
                g.fill();
            }
            return false;
        });
    }

    /** Record the win in meta and show the reward popup. */
    private showWinPopup(): void {
        const game = this.game;
        const ctx = this.ctx;
        if (!game || !ctx) return;
        const meta = ctx.meta;
        let total = 0;
        const lines: [string, number][] = [];
        let gifts: BoosterId[] = [];
        if (this.mode === 'daily') {
            total = meta.completeChallenge();
            lines.push(['Daily challenge', total]);
        } else {
            const r = meta.completeLevel(this.levelId, this.curLevel?.meta?.difficulty, game.continuesUsed);
            total = r.reward.total;
            gifts = r.gifts;
            if (r.firstClear) {
                if (r.reward.base > 0) lines.push(['Level cleared', r.reward.base]);
                if (r.reward.difficulty > 0) lines.push(['Difficulty bonus', r.reward.difficulty]);
                if (r.reward.clean > 0) lines.push(['No continues', r.reward.clean]);
            } else {
                lines.push(['Replay reward', r.reward.total]);
            }
        }
        this.result = { reward: total, gifts, firstClear: this.mode !== 'daily' && !meta.isCompleted(this.levelId), lines };
        if (gifts.length > 0) ctx.queueGifts(gifts);

        // panel: 45+40 inner padding, art 520, inset, 132 primary button;
        // even 40 px gaps between the three blocks.
        const boxH = lines.length * 50 + 140;
        const PH = 942 + boxH;
        const panel = this.popups.open(840, PH);
        if (!panel) return;
        Sfx.win();
        this.spawnConfetti();
        ribbonTitle(panel, 'Picture complete!', 'green');
        // rotating sunburst behind the framed art
        const artY = PH / 2 - 345;
        const rays = makeSprite(panel, 'Rays', 'rays', 700, 700);
        rays.node.setPosition(0, artY, 0);
        onTick(rays.node, (dt) => { rays.node.angle = (rays.node.angle + dt * 18) % 360; });
        const art = drawFullArt(panel, game.picture, 520);
        art.setPosition(0, artY, 0);
        // reward inset: left labels / right "+N" + coin, divider, total row
        const box = insetBox(panel, 0, PH / 2 - 645 - boxH / 2, 620, boxH);
        const L = -260, R = 260;
        let ly = boxH / 2 - 40;
        for (const [name, v] of lines) {
            const rl = makeLabel(box, name, 30, TXT_SOFT, L, ly, 'RL');
            rl.horizontalAlign = Label.HorizontalAlign.LEFT;
            rl.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
            rl.node.getComponent(UITransform)!.setContentSize(360, 44);
            const vl = makeGameLabel(box, `+${v}`, 30, { fill: TXT, x: R - 62, y: ly, name: 'RV' });
            vl.horizontalAlign = Label.HorizontalAlign.RIGHT;
            vl.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
            vl.node.getComponent(UITransform)!.setContentSize(140, 44);
            iconSprite(box, 'icon_coin', 30).node.setPosition(R - 24, ly, 0);
            ly -= 50;
        }
        const divY = ly + 25;
        // divider on its own child node — a Graphics on `box` would draw
        // underneath the 'Bg' sprite child and never be seen.
        const divN = makeNode('Div', box, 0, divY, 1, 1);
        const dg = divN.addComponent(Graphics);
        dg.lineWidth = 4;
        dg.strokeColor = new Color(0xb9, 0x9b, 0x6c, 255);
        dg.moveTo(L, 0);
        dg.lineTo(R, 0);
        dg.stroke();
        const totalY = divY - 52;
        iconSprite(box, 'icon_coin', 50).node.setPosition(-64, totalY, 0);
        const totalLbl = makeGameLabel(box, '0', 52, { fill: TXT, x: -26, y: totalY, name: 'Total' });
        totalLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        totalLbl.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        const shown = { v: 0 };
        tween(shown).to(0.6, { v: total }, {
            onUpdate: () => { totalLbl.string = String(Math.round(shown.v)); },
        }).start();

        const isLast = this.levelId >= ctx.levels.length;
        const by = -PH / 2 + 85 + 40 + 66;
        const fly = () => coinBurst(totalLbl.node, 12);
        if (this.mode !== 'daily' && !isLast) {
            const next = makeButton(panel, 'BtnNext', 'Next', 320, 132, 'green', btn(() => {
                fly();
                this.popups.close();
                ctx.play(this.levelId + 1, 'normal');
            }));
            next.setPosition(-170, by, 0);
            const home = makeButton(panel, 'BtnHome', 'Home', 320, 120, 'blue', btn(() => {
                fly();
                this.popups.close();
                ctx.go('home');
            }));
            home.setPosition(170, by - 6, 0);
        } else {
            const home = makeButton(panel, 'BtnHome', 'Home', 380, 132, 'blue', btn(() => {
                fly();
                this.popups.close();
                ctx.go('home');
            }));
            home.setPosition(0, by, 0);
        }
    }

    /** Trailing heart -1 tag inside a button face (white outlined text). */
    private heartMinus(face: Node, x: number): void {
        iconSprite(face, 'icon_heart', 38).node.setPosition(x, 6, 0);
        makeGameLabel(face, '-1', 30, { surface: 'blue', x: x + 44, y: 6, name: 'HM' });
    }

    private showPausePopup(): void {
        const game = this.game;
        const ctx = this.ctx;
        if (!game || !ctx || this.popups.isOpen) return;
        this.cancelTargetMode();
        const started = this.attemptStarted;
        const PH = DEBUG ? 940 : 780;
        const panel = this.popups.open(720, PH);
        if (!panel) return;
        ribbonTitle(panel, 'Paused', 'blue');
        const resume = makeButton(panel, 'BtnResume', 'Resume', 400, 132, 'orange', btn(() => this.popups.close()));
        resume.setPosition(0, PH / 2 - 151, 0);

        const loseAnd = (cb: () => void) => () => {
            if (started) {
                this.meta.loseLife();
                if (!this.meta.canPlay()) {
                    this.popups.close();
                    ctx.go('home');
                    ctx.openLives();
                    return;
                }
            }
            this.popups.close();
            cb();
        };
        const restart = makeButton(panel, 'BtnRestart', 'Restart', 400, 120, 'blue', btn(loseAnd(() => {
            this.playLevel(this.levelId, this.mode);
        })));
        restart.setPosition(0, PH / 2 - 307, 0);
        const home = makeButton(panel, 'BtnHome', 'Home', 400, 120, 'blue', btn(loseAnd(() => {
            ctx.go('home');
        })));
        home.setPosition(0, PH / 2 - 463, 0);
        if (started) {
            const rf = restart.getChildByName('Face')!;
            const hf = home.getChildByName('Face')!;
            rf.getComponentInChildren(Label)!.node.setPosition(-40, 6, 0);
            hf.getComponentInChildren(Label)!.node.setPosition(-40, 6, 0);
            this.heartMinus(rf, 70);
            this.heartMinus(hf, 70);
        }
        const snd = iconButton(panel, 'BtnSound', 110,
            this.meta.save.sound ? 'icon_sound_on' : 'icon_sound_off', () => {
                const on = !this.meta.save.sound;
                this.meta.setSound(on);
                Sfx.setMuted(!on);
                const sf = spriteFrame(on ? 'icon_sound_on' : 'icon_sound_off');
                if (sf) snd.sprite.spriteFrame = sf;
            });
        snd.node.setPosition(0, PH / 2 - 608, 0);

        if (DEBUG) {
            const dy = PH / 2 - 753;
            const skip = makeButton(panel, 'BtnSkip', 'Skip', 200, 100, 'blue', btn(() => {
                this.popups.close();
                this.playLevel(this.levelId + 1, this.mode);
            }));
            skip.setPosition(-220, dy, 0);
            const hint = makeButton(panel, 'BtnHint', 'Hint', 200, 100, 'blue', btn(() => {
                this.popups.close();
                this.showHint();
            }));
            hint.setPosition(0, dy, 0);
            const coins = makeButton(panel, 'BtnCoins', '+1000', 200, 100, 'blue', btn(() => {
                this.meta.earn(1000);
            }));
            coins.setPosition(220, dy, 0);
        }
    }

    private showJamPopup(): void {
        const game = this.game;
        const ctx = this.ctx;
        if (!game || !ctx) return;
        const meta = ctx.meta;
        const left = game.cfg.maxContinues - game.continuesUsed;
        const PH = left > 0 ? 570 : 400;
        const panel = this.popups.open(840, PH);
        if (!panel) return;
        ribbonTitle(panel, 'Road jammed', 'red');
        makeLabel(panel, 'The road is full of cars that can\'t collect.', 30, TXT_SOFT, 0, PH / 2 - 100);

        if (left > 0) {
            const afford = meta.save.coins >= CONTINUE_PRICE;
            const b = makeButton(panel, 'BtnPlus', '', 480, 132, 'green', btn(() => {
                if (meta.spend(CONTINUE_PRICE) && game.continueWithExtraSpot()) {
                    this.popups.close();
                    this.road?.setJammed(false);
                    this.road?.setCounter(game.spotsHeld, game.roadCapacity);
                }
            }));
            b.setPosition(0, PH / 2 - 221, 0);
            const face = b.getChildByName('Face')!;
            // "+1 road spot" [coin] 50 as one centred group.
            const group = makeNode('PriceGroup', face, 0, 6, 480, 60);
            const lbl = makeGameLabel(group, '+1 road spot', 38, { surface: 'green', x: 60, name: 'L' });
            lbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
            lbl.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
            iconSprite(group, 'icon_coin', 44).node.setPosition(104, 0, 0);
            const price = makeGameLabel(group, `${CONTINUE_PRICE}`, 38, { surface: 'green', x: 134, name: 'P' });
            price.horizontalAlign = Label.HorizontalAlign.LEFT;
            price.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
            const op = b.addComponent(UIOpacity);
            op.opacity = afford ? 255 : 120;
        }

        const loseAnd = (cb: () => void) => () => {
            meta.loseLife();
            this.popups.close();
            if (!meta.canPlay()) {
                ctx.go('home');
                ctx.openLives();
                return;
            }
            cb();
        };
        const trail = (b: Node) => {
            const face = b.getChildByName('Face')!;
            face.getComponentInChildren(Label)!.node.setPosition(-56, 6, 0);
            this.heartMinus(face, 40);
        };
        const ry = left > 0 ? PH / 2 - 377 : PH / 2 - 215;
        const retry = makeButton(panel, 'BtnRetry', 'Retry', 320, 120, 'blue', btn(loseAnd(() => {
            this.playLevel(this.levelId, this.mode);
        })));
        retry.setPosition(-170, ry, 0);
        trail(retry);
        const home = makeButton(panel, 'BtnHome', 'Home', 320, 120, 'blue', btn(loseAnd(() => {
            ctx.go('home');
        })));
        home.setPosition(170, ry, 0);
        trail(home);
    }

    private static readonly HINT_NODES_BIG = 120;

    private showHint(): void {
        const game = this.game;
        if (!game || this.popups.isOpen) return;
        // Fresh level: the stored solution is free and correct. Once the game
        // was mutated (booster) or any car left 'parked', run the live solver.
        const meta = this.curLevel?.meta;
        if (!game.mutated && meta?.solution?.length && game.cars.every(c => c.state === 'parked')) {
            this.lot?.pulse(meta.solution[0]);
            return;
        }
        const t0 = performance.now();
        const budget = game.cars.length > 50 ? GameRoot.HINT_NODES_BIG : 3000;
        const result = solve(game.clone(), { maxNodes: budget });
        const ms = performance.now() - t0;
        if (ms > 50) console.log(`[hint] solve ${ms.toFixed(0)}ms nodes=${result.nodes}`);
        if (result.solvable && result.taps.length > 0) {
            this.lot?.pulse(result.taps[0]);
        } else if (result.nodes >= budget) {
            toast('No hint available', this.node);
        } else {
            toast('No solution from here', this.node);
        }
    }

    update(dt: number): void {
        const ch = coverH();
        if (ch !== this.cover) {
            this.cover = ch;
            if (this.backG) drawBackdropFill(this.backG, ch);
        }
        // FPS counter (debug only)
        if (DEBUG && this.fpsLabel) {
            const inst = 1 / Math.max(dt, 1e-4);
            this.fps = this.fps === 0 ? inst : this.fps * 0.95 + inst * 0.05;
            const d = this.curLevel?.meta?.difficulty;
            this.fpsLabel.string = `${Math.round(this.fps)} FPS · ${VERSION}` +
                (d === undefined ? '' : ` · d${d.toFixed(1)}`);
        }

        this.popups.update(dt);
        this.uiFx.forEach((f) => {
            if (f(dt)) this.uiFx.delete(f);
        });
        this.lot?.update(dt);

        const game = this.game;
        if (!game) return;
        game.advance(Math.min(dt, game.cfg.maxAdvanceDt));
        const events = game.drainEvents();
        if (events.length > 0) this.handleEvents(events);
        this.road?.update(dt, game);
        this.picture?.update(dt);
        // Sand hiss follows the grains the view actually applied this frame.
        Sfx.feedSand(this.picture?.applied ?? 0, dt);
        // Win popup waits until the display grid is empty and no grains are
        // airborne (capped at 2 s so a stuck particle can't block it).
        if (this.winDelay >= 0) {
            this.winDelay += dt;
            const drained = this.picture?.drained ?? true;
            if (drained || this.winDelay >= 2) {
                this.winDelay = -1;
                this.showWinPopup();
            }
        }
    }
}
