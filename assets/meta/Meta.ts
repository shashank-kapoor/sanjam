// Sand Jam meta state: lives, coins, boosters, progress, daily rewards,
// daily challenge. Owns a SaveData and persists after every mutation.

import {
    BOOSTERS, BOOSTER_ORDER, CHALLENGE_REWARD, DAILY_REWARDS, LIFE_REGEN_MS,
    MAX_LIVES, REFILL_PRICE, REPLAY_REWARD, UNLOCK_GIFT, challengeLevelId,
    dayNumber, winReward, type BoosterId, type WinReward,
} from './Economy';
import { defaultSave, loadSave, writeSave, type KV, type SaveData } from './Save';

export class Meta {
    readonly save: SaveData;
    /** Called after every persisted mutation. */
    onChange: (() => void) | null = null;

    private readonly kv: KV;
    private readonly levelCount: number;
    private readonly now: () => number;
    private readonly tzOffsetMin: () => number;

    constructor(kv: KV, levelCount: number, now: () => number, tzOffsetMin: () => number) {
        this.kv = kv;
        this.levelCount = levelCount;
        this.now = now;
        this.tzOffsetMin = tzOffsetMin;
        this.save = loadSave(kv, now());
        this.syncLives();
    }

    private persist(): void {
        writeSave(this.kv, this.save);
        this.onChange?.();
    }

    // ---- lives ----

    /** Applies regen: +1 life per full interval elapsed, capped at MAX. */
    syncLives(): void {
        let changed = false;
        while (
            this.save.lives < MAX_LIVES
            && this.now() - this.save.livesAt >= LIFE_REGEN_MS
        ) {
            this.save.lives++;
            this.save.livesAt += LIFE_REGEN_MS;
            changed = true;
        }
        if (changed) this.persist();
    }

    get lives(): number {
        this.syncLives();
        return this.save.lives;
    }

    /** ms until the next life regenerates; 0 when full. */
    msToNextLife(): number {
        this.syncLives();
        if (this.save.lives >= MAX_LIVES) return 0;
        return Math.max(0, this.save.livesAt + LIFE_REGEN_MS - this.now());
    }

    canPlay(): boolean {
        return this.lives > 0;
    }

    /** Costs a life; starting the regen timer when dropping from full. */
    loseLife(): void {
        this.syncLives();
        if (this.save.lives >= MAX_LIVES) this.save.livesAt = this.now();
        this.save.lives = Math.max(0, this.save.lives - 1);
        this.persist();
    }

    refillLives(): boolean {
        this.syncLives();
        if (this.save.lives >= MAX_LIVES || this.save.coins < REFILL_PRICE) return false;
        this.save.coins -= REFILL_PRICE;
        this.save.lives = MAX_LIVES;
        this.persist();
        return true;
    }

    // ---- coins / boosters ----

    spend(n: number): boolean {
        if (this.save.coins < n) return false;
        this.save.coins -= n;
        this.persist();
        return true;
    }

    earn(n: number): void {
        this.save.coins += n;
        this.persist();
    }

    isUnlocked(b: BoosterId): boolean {
        return this.save.unlocked >= BOOSTERS[b].unlockLevel;
    }

    boosterCount(b: BoosterId): number {
        return this.save.boosters[b];
    }

    /** Unlocked AND (one in inventory OR affordable). */
    canUseBooster(b: BoosterId): boolean {
        if (!this.isUnlocked(b)) return false;
        return this.save.boosters[b] > 0 || this.save.coins >= BOOSTERS[b].price;
    }

    /** Consumes one from inventory, else buys one at its price. */
    consumeBooster(b: BoosterId): 'inventory' | 'bought' | null {
        if (!this.isUnlocked(b)) return null;
        if (this.save.boosters[b] > 0) {
            this.save.boosters[b]--;
            this.persist();
            return 'inventory';
        }
        if (this.save.coins >= BOOSTERS[b].price) {
            this.save.coins -= BOOSTERS[b].price;
            this.persist();
            return 'bought';
        }
        return null;
    }

    /**
     * Grants UNLOCK_GIFT of every booster whose unlock level is reached and
     * whose gift was not granted yet. Returns the newly gifted ids.
     */
    grantUnlockGifts(): BoosterId[] {
        const granted: BoosterId[] = [];
        for (const b of BOOSTER_ORDER) {
            if (this.save.unlocked >= BOOSTERS[b].unlockLevel && !this.save.giftedBoosters.includes(b)) {
                this.save.boosters[b] += UNLOCK_GIFT;
                this.save.giftedBoosters.push(b);
                granted.push(b);
            }
        }
        if (granted.length > 0) this.persist();
        return granted;
    }

    // ---- progress ----

    isCompleted(id: number): boolean {
        return this.save.completed.includes(id);
    }

    isPlayable(id: number): boolean {
        return id >= 1 && id <= this.save.unlocked;
    }

    /**
     * Records a normal-level win: reward coins, completion mark, unlock
     * progression capped at levelCount. Returns the reward, whether this
     * was the first clear, and any newly granted unlock gifts.
     */
    completeLevel(
        id: number,
        difficulty: number | undefined,
        continuesUsed: number,
    ): { reward: WinReward; firstClear: boolean; gifts: BoosterId[] } {
        const firstClear = !this.save.completed.includes(id);
        const reward = winReward(difficulty, firstClear, continuesUsed);
        this.save.coins += reward.total;
        if (firstClear) {
            this.save.completed.push(id);
            this.save.completed.sort((a, b) => a - b);
        }
        this.save.unlocked = Math.max(this.save.unlocked, Math.min(id + 1, this.levelCount));
        const gifts = this.grantUnlockGifts();
        this.persist();
        return { reward, firstClear, gifts };
    }

    // ---- daily ----

    today(): number {
        return dayNumber(this.now(), this.tzOffsetMin());
    }

    dailyAvailable(): boolean {
        return this.save.dailyDay !== this.today();
    }

    /**
     * Index into DAILY_REWARDS a claim now would grant: the streak
     * continues from yesterday else restarts at 0; wraps after 7.
     */
    dailyIndex(): number {
        return this.save.dailyDay === this.today() - 1
            ? this.save.dailyStreak % DAILY_REWARDS.length
            : 0;
    }

    claimDaily(): { index: number; coins: number; booster?: BoosterId } | null {
        if (!this.dailyAvailable()) return null;
        const index = this.dailyIndex();
        const reward = DAILY_REWARDS[index];
        const continued = this.save.dailyDay === this.today() - 1;
        this.save.dailyStreak = continued ? this.save.dailyStreak + 1 : 1;
        this.save.dailyDay = this.today();
        this.save.coins += reward.coins;
        if (reward.booster) this.save.boosters[reward.booster]++;
        this.persist();
        return { index, coins: reward.coins, booster: reward.booster };
    }

    challengeLevelId(): number {
        const top = Math.min(60, this.levelCount);
        const pool: number[] = [];
        for (let i = 11; i <= top; i++) pool.push(i);
        return challengeLevelId(this.today(), pool);
    }

    challengeDone(): boolean {
        return this.save.challengeDay === this.today();
    }

    /** Grants the challenge reward; a same-day repeat gives REPLAY_REWARD. */
    completeChallenge(): number {
        const coins = this.challengeDone() ? REPLAY_REWARD : CHALLENGE_REWARD;
        this.save.challengeDay = this.today();
        this.save.coins += coins;
        this.persist();
        return coins;
    }

    setSound(on: boolean): void {
        this.save.sound = on;
        this.persist();
    }

    setHaptics(on: boolean): void {
        this.save.haptics = on;
        this.persist();
    }

    resetAll(): void {
        Object.assign(this.save, defaultSave(this.now()));
        this.persist();
    }
}
