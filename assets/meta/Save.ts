// Sand Jam save format. Engine-free: works against any KV (localStorage
// in the shell, in-memory maps in tests).

import {
    BOOSTERS, MAX_LIVES, START_COINS, type BoosterId,
} from './Economy';

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }

export interface SaveData {
    v: 1;
    unlocked: number;            // highest playable level id, starts at 1
    completed: number[];         // level ids won at least once (sorted, unique)
    coins: number;
    boosters: Record<BoosterId, number>;
    giftedBoosters: BoosterId[]; // unlock gifts already granted
    lives: number;
    livesAt: number;             // ms timestamp regen is counted from (when lives < MAX)
    dailyDay: number;            // last claimed day number (-1 never)
    dailyStreak: number;         // current daily-claim streak length
    challengeDay: number;        // last day the challenge was WON (-1 never)
    sound: boolean;
    haptics: boolean;
}

export const SAVE_KEY = 'sandjam.save.v1';
const LEGACY_KEY = 'pj.levelIndex';

export function defaultSave(nowMs: number): SaveData {
    return {
        v: 1,
        unlocked: 1,
        completed: [],
        coins: START_COINS,
        boosters: { spot: 0, shuffle: 0, lift: 0, swap: 0 },
        giftedBoosters: [],
        lives: MAX_LIVES,
        livesAt: nowMs,
        dailyDay: -1,
        dailyStreak: 0,
        challengeDay: -1,
        sound: true,
        haptics: true,
    };
}

const num = (v: unknown, lo: number, hi: number, dflt: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : dflt;
    return Math.min(hi, Math.max(lo, n));
};
const bool = (v: unknown, dflt: boolean): boolean => (typeof v === 'boolean' ? v : dflt);
const isBoosterId = (v: unknown): v is BoosterId =>
    typeof v === 'string' && v in BOOSTERS;

/**
 * Parse + sanitise a v1 save (clamps numbers, drops unknown fields, fills
 * missing values with defaults). Corrupt JSON or a foreign version ->
 * default. When no v1 save exists, migrates the legacy 'pj.levelIndex'
 * (0-based index n -> unlocked = n+1, completed = 1..n).
 */
export function loadSave(kv: KV, nowMs: number): SaveData {
    const raw = kv.getItem(SAVE_KEY);
    if (raw === null) {
        const migrated = defaultSave(nowMs);
        const legacy = Number.parseInt(kv.getItem(LEGACY_KEY) ?? '', 10);
        if (Number.isInteger(legacy) && legacy > 0) {
            migrated.unlocked = legacy + 1;
            migrated.completed = Array.from({ length: legacy }, (_, i) => i + 1);
        }
        writeSave(kv, migrated);
        return migrated;
    }
    let p: unknown;
    try {
        p = JSON.parse(raw);
    } catch {
        return defaultSave(nowMs);
    }
    if (typeof p !== 'object' || p === null || (p as { v?: unknown }).v !== 1) {
        return defaultSave(nowMs);
    }
    const o = p as Record<string, unknown>;
    const d = defaultSave(nowMs);
    const s: SaveData = {
        v: 1,
        unlocked: num(o.unlocked, 1, 1e6, d.unlocked),
        completed: Array.isArray(o.completed)
            ? Array.from(new Set(o.completed.filter((x): x is number =>
                typeof x === 'number' && Number.isInteger(x) && x >= 1))).sort((a, b) => a - b)
            : [],
        coins: num(o.coins, 0, 1e9, d.coins),
        boosters: { spot: 0, shuffle: 0, lift: 0, swap: 0 },
        giftedBoosters: Array.isArray(o.giftedBoosters)
            ? Array.from(new Set(o.giftedBoosters.filter(isBoosterId)))
            : [],
        lives: num(o.lives, 0, MAX_LIVES, d.lives),
        livesAt: num(o.livesAt, 0, 1e15, d.livesAt),
        dailyDay: num(o.dailyDay, -1, 1e9, d.dailyDay),
        dailyStreak: num(o.dailyStreak, 0, 1e6, d.dailyStreak),
        challengeDay: num(o.challengeDay, -1, 1e9, d.challengeDay),
        sound: bool(o.sound, d.sound),
        haptics: bool(o.haptics, d.haptics),
    };
    const b = (o.boosters ?? {}) as Record<string, unknown>;
    for (const id of Object.keys(s.boosters) as BoosterId[]) {
        s.boosters[id] = num(b[id], 0, 1e6, 0);
    }
    return s;
}

export function writeSave(kv: KV, s: SaveData): void {
    kv.setItem(SAVE_KEY, JSON.stringify(s));
}
