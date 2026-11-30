import { describe, expect, it } from 'vitest';
import {
    BOOSTERS, CHALLENGE_REWARD, CONTINUE_PRICE, DAILY_REWARDS, LIFE_REGEN_MS,
    MAX_LIVES, REFILL_PRICE, REPLAY_REWARD, START_COINS, UNLOCK_GIFT,
    albumOf, challengeLevelId, dayNumber, winReward,
} from '../assets/meta/Economy';
import { Meta } from '../assets/meta/Meta';
import { SAVE_KEY, type KV } from '../assets/meta/Save';

class MemKV implements KV {
    map = new Map<string, string>();
    getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
    setItem(k: string, v: string) { this.map.set(k, v); }
}

const DAY = 86400000;
/** Fake clock helpers. */
function clock(t0 = 1_700_000_000_000) {
    let t = t0;
    return {
        now: () => t,
        adv: (ms: number) => { t += ms; },
        tz: () => 0,
    };
}
const make = (kv: KV, c: ReturnType<typeof clock>, levelCount = 120) =>
    new Meta(kv, levelCount, c.now, c.tz);

describe('save load/sanitise', () => {
    it('fresh save has sane defaults', () => {
        const c = clock();
        const m = make(new MemKV(), c);
        expect(m.save.v).toBe(1);
        expect(m.save.unlocked).toBe(1);
        expect(m.save.coins).toBe(START_COINS);
        expect(m.save.lives).toBe(MAX_LIVES);
        expect(m.save.sound).toBe(true);
        expect(m.save.dailyDay).toBe(-1);
    });

    it('corrupt JSON falls back to default', () => {
        const kv = new MemKV();
        kv.setItem(SAVE_KEY, '{not json');
        const m = make(kv, clock());
        expect(m.save.unlocked).toBe(1);
        expect(m.save.coins).toBe(START_COINS);
    });

    it('partial/unknown fields are sanitised', () => {
        const kv = new MemKV();
        kv.setItem(SAVE_KEY, JSON.stringify({
            v: 1, unlocked: -5, coins: 'x', lives: 99, junk: true,
            boosters: { spot: -3, lift: 4, bogus: 9 },
            completed: [3, 3, 1, 'a', -1, 2.5],
        }));
        const m = make(kv, clock());
        expect(m.save.unlocked).toBe(1);
        expect(m.save.coins).toBe(START_COINS);
        expect(m.save.lives).toBe(MAX_LIVES);
        expect(m.save.boosters.spot).toBe(0);
        expect(m.save.boosters.lift).toBe(4);
        expect('bogus' in m.save.boosters).toBe(false);
        expect(m.save.completed).toEqual([1, 3]);
    });

    it('migrates the legacy pj.levelIndex key when no v1 save exists', () => {
        const kv = new MemKV();
        kv.setItem('pj.levelIndex', '41'); // 0-based -> unlocked 42, done 1..41
        const m = make(kv, clock());
        expect(m.save.unlocked).toBe(42);
        expect(m.save.completed.length).toBe(41);
        expect(m.isCompleted(41)).toBe(true);
        expect(m.isCompleted(42)).toBe(false);
    });

    it('does not migrate legacy when a v1 save exists', () => {
        const kv = new MemKV();
        kv.setItem('pj.levelIndex', '41');
        kv.setItem(SAVE_KEY, JSON.stringify({ v: 1, unlocked: 7, coins: 55 }));
        const m = make(kv, clock());
        expect(m.save.unlocked).toBe(7);
        expect(m.save.coins).toBe(55);
    });
});

describe('lives', () => {
    it('regen applies across intervals and caps at MAX with carry-over', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        // drain to 2 lives; timer started when leaving MAX
        m.loseLife(); m.loseLife(); m.loseLife();
        expect(m.lives).toBe(2);
        c.adv(LIFE_REGEN_MS * 2 + 1000); // +2 lives, 1s carry-over
        expect(m.lives).toBe(4);
        c.adv(LIFE_REGEN_MS * 5); // would overfill -> capped
        expect(m.lives).toBe(MAX_LIVES);
        expect(m.msToNextLife()).toBe(0);
    });

    it('loseLife from full starts the timer', () => {
        const c = clock();
        const m = make(new MemKV(), c);
        m.loseLife();
        expect(m.save.livesAt).toBe(c.now());
        expect(m.lives).toBe(MAX_LIVES - 1);
        expect(m.msToNextLife()).toBeGreaterThan(0);
    });

    it('canPlay and refill', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        for (let i = 0; i < MAX_LIVES; i++) m.loseLife();
        expect(m.lives).toBe(0);
        expect(m.canPlay()).toBe(false);
        expect(m.refillLives()).toBe(false); // 100 < REFILL_PRICE 150
        m.earn(100);
        expect(m.refillLives()).toBe(true);
        expect(m.lives).toBe(MAX_LIVES);
        expect(m.canPlay()).toBe(true);
    });

    it('refill costs REFILL_PRICE and fails when broke or full', () => {
        const m = make(new MemKV(), clock());
        m.earn(1000);
        m.loseLife();
        const coins = m.save.coins;
        expect(m.refillLives()).toBe(true);
        expect(m.save.coins).toBe(coins - REFILL_PRICE);
        expect(m.lives).toBe(MAX_LIVES);
        expect(m.refillLives()).toBe(false); // already full
    });
});

describe('coins and boosters', () => {
    it('spend never goes negative', () => {
        const m = make(new MemKV(), clock());
        expect(m.spend(START_COINS + 1)).toBe(false);
        expect(m.save.coins).toBe(START_COINS);
        expect(m.spend(START_COINS)).toBe(true);
        expect(m.save.coins).toBe(0);
    });

    it('consumeBooster is inventory-first then purchase; locked -> null', () => {
        const m = make(new MemKV(), clock());
        m.save.unlocked = 12; // spot(5), shuffle(8), lift(12) unlocked; swap(18) locked
        expect(m.consumeBooster('swap')).toBeNull();
        expect(m.canUseBooster('swap')).toBe(false);
        m.save.boosters.spot = 1;
        expect(m.consumeBooster('spot')).toBe('inventory');
        expect(m.boosterCount('spot')).toBe(0);
        expect(m.consumeBooster('spot')).toBe('bought');
        expect(m.save.coins).toBe(START_COINS - BOOSTERS.spot.price);
        // cannot afford now
        expect(m.consumeBooster('shuffle')).toBeNull();
        expect(m.canUseBooster('lift')).toBe(false);
    });

    it('unlock gifts are granted once per booster', () => {
        const m = make(new MemKV(), clock());
        m.save.unlocked = 8;
        expect(m.grantUnlockGifts().sort()).toEqual(['shuffle', 'spot']);
        expect(m.boosterCount('spot')).toBe(UNLOCK_GIFT);
        expect(m.grantUnlockGifts()).toEqual([]);
        m.save.unlocked = 12;
        expect(m.grantUnlockGifts()).toEqual(['lift']);
    });
});

describe('progress', () => {
    it('completeLevel rewards first clear and unlocks the next level', () => {
        const m = make(new MemKV(), clock());
        const r = m.completeLevel(3, 4.2, 0);
        expect(r.firstClear).toBe(true);
        expect(r.reward.total).toBe(20 + Math.round(3 * 4.2) + 10);
        expect(r.reward.clean).toBe(10);
        expect(m.save.unlocked).toBe(4);
        expect(m.isCompleted(3)).toBe(true);
        // replay: REPLAY_REWARD flat, no re-completion change
        const coins = m.save.coins;
        const r2 = m.completeLevel(3, 4.2, 0);
        expect(r2.firstClear).toBe(false);
        expect(r2.reward.total).toBe(REPLAY_REWARD);
        expect(m.save.coins).toBe(coins + REPLAY_REWARD);
        // unlock gift fired inside completeLevel (unlocked 4 -> nothing yet)
        expect(r.gifts).toEqual([]);
    });

    it('dirty first clear drops the clean bonus', () => {
        const m = make(new MemKV(), clock());
        const r = m.completeLevel(1, 2, 2);
        expect(r.reward.clean).toBe(0);
        expect(r.reward.total).toBe(20 + 6);
    });

    it('unlock progression caps at levelCount and gifts fire on unlock', () => {
        const m = make(new MemKV(), clock(), 6);
        const r = m.completeLevel(6, 1, 0);
        expect(m.save.unlocked).toBe(6); // capped at levelCount
        expect(r.gifts).toEqual(['spot']); // unlockLevel 5 now reached
        expect(m.boosterCount('spot')).toBe(UNLOCK_GIFT);
    });

    it('winReward pure function', () => {
        expect(winReward(5, true, 0).total).toBe(20 + 15 + 10);
        expect(winReward(undefined, true, 0).total).toBe(30);
        expect(winReward(5, false, 0).total).toBe(REPLAY_REWARD);
        expect(winReward(5, true, 1).clean).toBe(0);
    });
});

describe('daily and challenge', () => {
    it('daily streak continues, resets and wraps; no double claim', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        expect(m.dailyAvailable()).toBe(true);
        expect(m.dailyIndex()).toBe(0);
        const r1 = m.claimDaily();
        expect(r1!.index).toBe(0);
        expect(r1!.coins).toBe(DAILY_REWARDS[0].coins);
        expect(m.dailyAvailable()).toBe(false); // same day
        expect(m.claimDaily()).toBeNull();
        c.adv(DAY); // next day -> streak 2 -> index 1
        expect(m.dailyIndex()).toBe(1);
        m.claimDaily();
        c.adv(DAY * 2); // skipped a day -> reset to 0
        expect(m.dailyIndex()).toBe(0);
        m.claimDaily();
        // run a full 7-day streak to wrap the index
        for (let i = 1; i <= 6; i++) { c.adv(DAY); m.claimDaily(); }
        c.adv(DAY);
        expect(m.dailyIndex()).toBe(0); // wraps after 7
        const r = m.claimDaily();
        expect(r!.index).toBe(0);
    });

    it('day 7 grants the booster reward', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        for (let i = 0; i < 6; i++) { m.claimDaily(); c.adv(DAY); }
        const r = m.claimDaily();
        expect(r!.index).toBe(6);
        expect(r!.booster).toBe('lift');
        expect(m.boosterCount('lift')).toBe(1);
    });

    it('dayNumber honours the tz offset', () => {
        const t = DAY * 100 + 30 * 60000; // 00:30 UTC on day index 100
        expect(dayNumber(t, 0)).toBe(100);
        expect(dayNumber(t, 60)).toBe(99);   // UTC-1: local 23:30 the day before
        expect(dayNumber(t, -660)).toBe(100); // UTC+11: local 11:30 same day
        expect(dayNumber(t, -1430)).toBe(101); // UTC+23:50 -> next local day
    });

    it('challenge id is deterministic, in pool, never repeats on consecutive days', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        const pool: number[] = [];
        for (let i = 11; i <= 60; i++) pool.push(i);
        let prev = -1;
        for (let d = 0; d < 30; d++) {
            const id = m.challengeLevelId();
            expect(pool).toContain(id);
            expect(id).not.toBe(prev);
            prev = id;
            c.adv(DAY);
        }
        // same day, same result on a fresh Meta
        c.adv(-DAY);
        const m2 = make(kv, c);
        expect(m2.challengeLevelId()).toBe(prev);
    });

    it('challenge reward: full once per day, replay after', () => {
        const m = make(new MemKV(), clock());
        expect(m.completeChallenge()).toBe(CHALLENGE_REWARD);
        expect(m.challengeDone()).toBe(true);
        expect(m.completeChallenge()).toBe(REPLAY_REWARD);
    });
});

describe('persistence', () => {
    it('a new Meta on the same KV sees the same state', () => {
        const kv = new MemKV();
        const c = clock();
        const m = make(kv, c);
        m.earn(500);
        m.completeLevel(4, 3, 0);
        m.claimDaily();
        m.setSound(false);
        const m2 = make(kv, c);
        expect(m2.save.coins).toBe(m.save.coins);
        expect(m2.save.unlocked).toBe(m.save.unlocked);
        expect(m2.save.completed).toEqual(m.save.completed);
        expect(m2.save.dailyStreak).toBe(m.save.dailyStreak);
        expect(m2.save.sound).toBe(false);
    });

    it('onChange fires on mutation', () => {
        const m = make(new MemKV(), clock());
        let n = 0;
        m.onChange = () => n++;
        m.earn(5);
        m.setHaptics(false);
        expect(n).toBeGreaterThanOrEqual(2);
    });
});

describe('album helper', () => {
    it('albumOf maps 10 levels per album, last album clamps', () => {
        expect(albumOf(1)).toBe(0);
        expect(albumOf(10)).toBe(0);
        expect(albumOf(11)).toBe(1);
        expect(albumOf(100)).toBe(9);
        expect(albumOf(120)).toBe(11);
    });
});
