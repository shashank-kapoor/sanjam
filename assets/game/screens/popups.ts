import { Label, Sprite, UIOpacity, UITransform } from 'cc';
import {
    BOOSTERS, DAILY_REWARDS, MAX_LIVES, REFILL_PRICE,
    type BoosterId,
} from '../../meta/Economy';
import { Sfx } from '../Sfx';
import { spriteFrame } from '../sprites';
import {
    TXT, TXT_SOFT, VERSION, makeButton, makeGameLabel, makeLabel, makeNode, setButtonVariant,
} from '../ui';
import type { AppCtx } from './ctx';
import {
    btn, coinBurst, iconButton, iconSprite, insetBox, onTick, popupClose,
    ribbonTitle,
} from '../widgets';
import { makeSprite } from '../sprites';

/** "Daily gift" — 7 day cards + Claim (green ribbon). */
export function showDailyPopup(ctx: AppCtx): void {
    const PH = 620;
    const panel = ctx.popups.open(1000, PH);
    if (!panel) return;
    ribbonTitle(panel, 'Daily gift', 'green');
    popupClose(panel, ctx.popups);

    const { meta } = ctx;
    const available = meta.dailyAvailable();
    const todayIdx = available
        ? meta.dailyIndex()
        : (meta.save.dailyStreak - 1 + DAILY_REWARDS.length) % DAILY_REWARDS.length;

    const cw = 112, ch = 200, gap = 8;
    const gridW = 7 * cw + 6 * gap;
    DAILY_REWARDS.forEach((r, i) => {
        const x = -gridW / 2 + cw / 2 + i * (cw + gap);
        const isToday = i === todayIdx;
        const done = i < todayIdx || (i === todayIdx && !available);
        const cell = makeNode(`Day${i + 1}`, panel, x, PH / 2 - 205, cw, ch);
        makeSprite(cell, 'Bg', isToday ? 'card_today' : 'card', cw, ch, Sprite.Type.SLICED);
        if (isToday) cell.setScale(1.06, 1.06, 1);
        makeLabel(cell, `Day ${i + 1}`, 25, isToday ? TXT : TXT_SOFT, 0, 52);
        if (done) {
            iconSprite(cell, 'icon_check', 56).node.setPosition(0, -10, 0);
        } else {
            iconSprite(cell, 'icon_coin', r.booster ? 40 : 48)
                .node.setPosition(r.booster ? -20 : 0, 10, 0);
            if (r.booster) {
                iconSprite(cell, 'boost_lift', 36).node.setPosition(26, 10, 0);
            }
            makeGameLabel(cell, `${r.coins}`, 32, { fill: TXT, y: -34, name: 'N' });
        }
    });

    if (available) {
        const c = makeButton(panel, 'BtnClaim', 'Claim', 340, 132, 'green', btn(() => {
            meta.claimDaily();
            coinBurst(panel, 12);
            ctx.popups.close();
        }));
        c.setPosition(0, PH / 2 - 431, 0);
    } else {
        makeLabel(panel, 'Come back tomorrow', 34, TXT_SOFT, 0, PH / 2 - 420);
    }
}

/** Lives: 5 big glossy hearts, countdown inset, refill for coins. */
export function showLivesPopup(ctx: AppCtx): void {
    const PH = 580;
    const panel = ctx.popups.open(760, PH);
    if (!panel) return;
    const { meta } = ctx;
    ribbonTitle(panel, 'Lives', 'blue');
    popupClose(panel, ctx.popups);

    const hearts: Sprite[] = [];
    for (let i = 0; i < MAX_LIVES; i++) {
        const h = iconSprite(panel, 'icon_heart', 96);
        h.node.setPosition(-200 + i * 100, PH / 2 - 153, 0);
        hearts.push(h.sprite);
    }
    const box = insetBox(panel, 0, PH / 2 - 243, 520, 84);
    const sub = makeLabel(box, '', 32, TXT, 0, 0);

    const refill = makeButton(panel, 'BtnRefill', '', 460, 132, 'green', btn(() => {
        if (meta.refillLives()) ctx.popups.close();
    }));
    refill.setPosition(0, PH / 2 - 391, 0);
    const face = refill.getChildByName('Face')!;
    iconSprite(face, 'icon_coin', 52).node.setPosition(-106, 6, 0);
    makeGameLabel(face, `Refill  ${REFILL_PRICE}`, 42, { surface: 'green', x: 24, y: 6, name: 'L' });
    const refillOp = refill.addComponent(UIOpacity);

    const refresh = () => {
        const lives = meta.lives;
        hearts.forEach((h, i) => {
            const sf = spriteFrame(i < lives ? 'icon_heart' : 'icon_heart_off');
            if (sf) h.spriteFrame = sf;
        });
        const full = lives >= MAX_LIVES;
        if (full) {
            sub.string = 'Lives are full';
        } else {
            const s = Math.ceil(meta.msToNextLife() / 1000);
            sub.string = `Next life in ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        }
        const can = !full && meta.save.coins >= REFILL_PRICE;
        refillOp.opacity = can ? 255 : 120;
    };
    refresh();
    onTick(panel, () => refresh());
}

/** Settings: sound toggle, reset progress, version. */
export function showSettingsPopup(ctx: AppCtx): void {
    const PH = 560;
    const panel = ctx.popups.open(760, PH);
    if (!panel) return;
    const { meta } = ctx;
    ribbonTitle(panel, 'Settings', 'blue');
    popupClose(panel, ctx.popups);

    const srow = insetBox(panel, 0, PH / 2 - 160, 560, 110);
    makeLabel(srow, 'Sound', 40, TXT, -140, 0, 'L');
    const snd = iconButton(srow, 'BtnSound', 100,
        meta.save.sound ? 'icon_sound_on' : 'icon_sound_off', () => {
            const on = !meta.save.sound;
            meta.setSound(on);
            Sfx.setMuted(!on);
            const sf = spriteFrame(on ? 'icon_sound_on' : 'icon_sound_off');
            if (sf) snd.sprite.spriteFrame = sf;
        });
    snd.node.setPosition(180, 0, 0);

    let confirming = false;
    const reset = makeButton(panel, 'BtnReset', 'Reset progress', 480, 120, 'blue', btn(() => {
        if (!confirming) {
            confirming = true;
            setButtonVariant(reset, 'red');
            const l = reset.getComponentInChildren(Label);
            if (l) l.string = 'Tap again to confirm';
            return;
        }
        meta.resetAll();
        ctx.popups.close();
        ctx.go('home');
    }));
    reset.setPosition(0, PH / 2 - 315, 0);

    makeLabel(panel, `Sand Jam ${VERSION}`, 26, TXT_SOFT, 0, PH / 2 - 428);
}

/** "New booster!" — icon on rays, name, blurb, "x2" badge. */
export function showUnlockPopup(ctx: AppCtx, b: BoosterId): void {
    const PH = 900;
    const panel = ctx.popups.open(760, PH);
    if (!panel) return;
    const def = BOOSTERS[b];
    ribbonTitle(panel, 'New booster!', 'orange');
    popupClose(panel, ctx.popups);

    const cy = PH / 2 - 255;
    const rays = makeSprite(panel, 'Rays', 'rays', 340, 340);
    rays.node.setPosition(0, cy, 0);
    onTick(rays.node, (dt) => { rays.node.angle = (rays.node.angle + dt * 18) % 360; });
    iconSprite(panel, `boost_${b}`, 140).node.setPosition(0, cy, 0);
    const badge = makeNode('X2', panel, 96, cy - 70, 84, 84);
    makeSprite(badge, 'Bg', 'badge_green', 84, 84);
    makeGameLabel(badge, 'x2', 32, { surface: 'green', y: -2 });
    makeGameLabel(panel, def.name, 46, { fill: TXT, y: cy - 209, name: 'Name' });
    const blurb = makeLabel(panel, def.blurb, 28, TXT_SOFT, 0, cy - 302, 'Blurb');
    blurb.overflow = Label.Overflow.RESIZE_HEIGHT;
    blurb.node.getComponent(UITransform)!.setContentSize(580, 100);
    const ok = makeButton(panel, 'BtnOk', 'Got it', 340, 132, 'green', btn(() => ctx.popups.close()));
    ok.setPosition(0, cy - 458, 0);
}
