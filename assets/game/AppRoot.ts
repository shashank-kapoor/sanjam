import {
    _decorator, Color, Component, Graphics, JsonAsset, Node,
    resources, sys, tween, UIOpacity,
} from 'cc';
import type { LevelSpec } from '../core/types';
import { Meta } from '../meta/Meta';
import type { BoosterId } from '../meta/Economy';
import { GameRoot } from './GameRoot';
import { Sfx } from './Sfx';
import { loadFonts, loadSprites } from './sprites';
import { CREAM, coverH, DESIGN_H, DESIGN_W, drawBackdropFill, makeNode } from './ui';
import { PopupHost, setToastLayer } from './widgets';
import type { AppCtx, Screen, ScreenName } from './screens/ctx';
import { HomeScreen } from './screens/HomeScreen';
import { LevelsScreen } from './screens/LevelsScreen';
import { GalleryScreen } from './screens/GalleryScreen';
import {
    showDailyPopup, showLivesPopup, showUnlockPopup,
} from './screens/popups';

const { ccclass } = _decorator;

const LEGACY_MUTE_KEY = 'pj.muted';

/**
 * App shell: owns levels, Meta, the shared backdrop, and the screen
 * switcher (home/game/levels/gallery, 0.2 s cross-fade). Launches on HOME.
 */
@ccclass('AppRoot')
export class AppRoot extends Component implements AppCtx {
    meta!: Meta;
    levels: LevelSpec[] = [];
    popups!: PopupHost;

    private screenLayer!: Node;
    private popupLayer!: Node;
    private readonly screens = new Map<ScreenName, Screen>();
    private active: ScreenName | null = null;
    private gameRoot: GameRoot | null = null;
    private pendingGifts: BoosterId[] = [];
    private autoDailyDay = -1;
    private playLockT = 0;
    private backG: Graphics | null = null;
    private cover = 0;

    onLoad(): void {
        const spritesReady = loadSprites();
        const fontsReady = loadFonts();
        const levelsReady = new Promise<LevelSpec[]>((res) => {
            resources.loadDir('levels', JsonAsset, (err, assets) => {
                if (err) {
                    console.error('failed to load levels', err);
                    res([]);
                    return;
                }
                res(assets
                    .map(a => a.json as unknown as LevelSpec)
                    .sort((a, b) => a.id - b.id));
            });
        });
        const sfxReady = Sfx.init(this.node);
        Promise.all([spritesReady, fontsReady, levelsReady, sfxReady]).then(([, , levels]) => {
            this.levels = levels;
            this.meta = new Meta(
                sys.localStorage,
                Math.max(1, levels.length),
                () => Date.now(),
                () => new Date().getTimezoneOffset(),
            );
            // migrate the old Sfx mute flag into save.sound
            const legacy = sys.localStorage.getItem(LEGACY_MUTE_KEY);
            if (legacy !== null) {
                this.meta.setSound(legacy !== '1');
                sys.localStorage.removeItem(LEGACY_MUTE_KEY);
            }
            Sfx.setMuted(!this.meta.save.sound);
            this.meta.onChange = () => this.screens.get(this.active!)?.refresh?.();
            this.node.on(Node.EventType.TOUCH_START, () => Sfx.unlock());

            // shared backdrop: cream fill only (each screen draws its own art)
            const back = makeNode('Backdrop', this.node, 0, 0, DESIGN_W, DESIGN_H);
            this.backG = back.addComponent(Graphics);
            this.cover = coverH();
            drawBackdropFill(this.backG, this.cover);

            this.screenLayer = makeNode('Screens', this.node, 0, 0, DESIGN_W, DESIGN_H);
            this.popupLayer = makeNode('Popups', this.node, 0, 0, DESIGN_W, DESIGN_H);
            this.popups = new PopupHost(this.popupLayer);
            setToastLayer(makeNode('Toasts', this.node, 0, 0, DESIGN_W, DESIGN_H));

            this.go('home');
        });
    }

    private screen(name: ScreenName): Screen {
        let s = this.screens.get(name);
        if (!s) {
            switch (name) {
                case 'home': s = new HomeScreen(this, this.screenLayer); break;
                case 'levels': s = new LevelsScreen(this, this.screenLayer); break;
                case 'gallery': s = new GalleryScreen(this, this.screenLayer); break;
                default: {
                    const n = makeNode('Game', this.screenLayer, 0, 0, DESIGN_W, DESIGN_H);
                    const g = n.addComponent(GameRoot);
                    g.init(this);
                    this.gameRoot = g;
                    s = g;
                    break;
                }
            }
            s.node.active = false;
            this.screens.set(name, s);
        }
        return s;
    }

    /** Cross-fade to a screen (0.2 s). */
    go(name: ScreenName): void {
        const next = this.screen(name);
        if (this.active === name) {
            next.refresh?.();
            return;
        }
        this.screens.forEach((s, n) => {
            if (n === name || !s.node.active) return;
            const op = s.node.getComponent(UIOpacity) ?? s.node.addComponent(UIOpacity);
            const node = s.node;
            tween(op).to(0.2, { opacity: 0 }).call(() => {
                node.active = false;
                op.opacity = 255;
            }).start();
        });
        this.active = name;
        next.node.active = true;
        const op = next.node.getComponent(UIOpacity) ?? next.node.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op).to(0.2, { opacity: 255 }).start();
        next.refresh?.();

        // queued booster-unlock popup appears on the next screen
        if (this.pendingGifts.length > 0) {
            const gift = this.pendingGifts.shift()!;
            this.scheduleOnce(() => showUnlockPopup(this, gift), 0.3);
        }
        // first HOME visit of a day: auto daily popup after 0.5 s
        if (name === 'home' && this.meta.dailyAvailable() && this.autoDailyDay !== this.meta.today()) {
            this.autoDailyDay = this.meta.today();
            this.scheduleOnce(() => {
                if (this.active === 'home' && this.meta.dailyAvailable()) {
                    showDailyPopup(this);
                }
            }, 0.5);
        }
    }

    /** Lives-gated level start (Play, Levels, Replay, Daily, Next, Retry). */
    play(id: number, mode: 'normal' | 'daily' = 'normal'): void {
        if (!this.meta.canPlay()) {
            this.openLives();
            return;
        }
        const now = performance.now();
        if (now < this.playLockT) return;
        this.playLockT = now + 500;
        this.gameRoot = this.screen('game') as GameRoot;
        this.gameRoot.playLevel(id, mode);
        this.go('game');
    }

    queueGifts(gifts: BoosterId[]): void {
        this.pendingGifts.push(...gifts);
    }

    openLives(): void {
        showLivesPopup(this);
    }

    update(dt: number): void {
        const ch = coverH();
        if (this.backG && ch !== this.cover) {
            this.cover = ch;
            drawBackdropFill(this.backG, ch);
        }
        this.popups?.update(dt);
        const s = this.active ? this.screens.get(this.active) : null;
        // GameRoot updates itself via the component lifecycle.
        if (s && this.active !== 'game') s.update?.(dt);
    }
}
