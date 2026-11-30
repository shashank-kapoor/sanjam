// Sand Jam economy constants + pure helpers. Engine-free (no `cc` imports).

export type BoosterId = 'spot' | 'shuffle' | 'lift' | 'swap';

export const BOOSTERS: Record<BoosterId, { name: string; blurb: string; unlockLevel: number; price: number }> = {
    spot: { name: 'Extra spot', blurb: 'Adds one road spot for this level', unlockLevel: 5, price: 60 },
    shuffle: { name: 'Shuffle', blurb: 'Re-deals the colours of the parked cars into a winnable order', unlockLevel: 8, price: 80 },
    lift: { name: 'Lift', blurb: 'Lifts one car straight onto the road, ignoring blockers', unlockLevel: 12, price: 120 },
    swap: { name: 'Swap', blurb: 'Trades the colours of two parked cars', unlockLevel: 18, price: 100 },
};
export const BOOSTER_ORDER: BoosterId[] = ['spot', 'shuffle', 'lift', 'swap'];

export const START_COINS = 100;
export const UNLOCK_GIFT = 2; // free boosters granted when one unlocks
export const CONTINUE_PRICE = 50;
export const REFILL_PRICE = 150;
export const MAX_LIVES = 5;
export const LIFE_REGEN_MS = 30 * 60 * 1000;
export const REPLAY_REWARD = 5;
export const CHALLENGE_REWARD = 100;

export const DAILY_REWARDS: Array<{ coins: number; booster?: BoosterId }> = [
    { coins: 30 }, { coins: 40 }, { coins: 50 }, { coins: 60 }, { coins: 80 }, { coins: 100 }, { coins: 150, booster: 'lift' },
];

export interface WinReward { base: number; difficulty: number; clean: number; total: number }

/**
 * First clear: base 20 + round(3*difficulty) + 10 when no continues were
 * used. Replay (or a level already won once): REPLAY_REWARD flat.
 */
export function winReward(difficulty: number | undefined, firstClear: boolean, continuesUsed: number): WinReward {
    if (!firstClear) return { base: REPLAY_REWARD, difficulty: 0, clean: 0, total: REPLAY_REWARD };
    const diff = Math.round(3 * (difficulty ?? 0));
    const clean = continuesUsed === 0 ? 10 : 0;
    return { base: 20, difficulty: diff, clean, total: 20 + diff + clean };
}

/** Local calendar day number under the given minute UTC offset. */
export function dayNumber(nowMs: number, tzOffsetMin: number): number {
    return Math.floor((nowMs - tzOffsetMin * 60000) / 86400000);
}

/**
 * Deterministic challenge level for a day: an integer hash (avalanche
 * mix) picks from `pool`; when it collides with yesterday's pick the next
 * pool entry is taken instead, so consecutive days never repeat.
 */
export function challengeLevelId(day: number, pool: number[]): number {
    if (pool.length === 0) return -1;
    const hash = (d: number): number => {
        let h = (d ^ 0x9e3779b9) >>> 0;
        h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
        h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
        return (h ^ (h >>> 15)) >>> 0;
    };
    let i = hash(day) % pool.length;
    if (pool.length > 1 && i === hash(day - 1) % pool.length) {
        i = (i + 1) % pool.length;
    }
    return pool[i];
}

export const ALBUM_SIZE = 10;
export const ALBUM_NAMES: string[] = [
    'First Grains', 'Warm Dunes', 'Open Roads', 'Seaside', 'Little Towns',
    'Wild Gardens', 'High Peaks', 'Deep Reef', 'Night Skies', 'Festival',
    'Grand Views', 'Master Works',
];

/** 0-based album index of a level id (10 levels per album, last clamps). */
export function albumOf(levelId: number): number {
    return Math.min(ALBUM_NAMES.length - 1, Math.floor((levelId - 1) / ALBUM_SIZE));
}
