import { Game } from './Game';
import { settle } from './Solver';

export interface RecolorPlan {
    /** New (color, capacity) for every car that was parked at call time. */
    assign: Array<{ id: number; color: string; capacity: number }>;
    /** Tap order that wins the level after the assign is applied. */
    taps: number[];
}

/** Mulberry32: seed -> () => number in [0,1). Deterministic. */
export function makeRng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface Token { len: number; color: string; capacity: number }

/**
 * Shuffle booster, constructive greedy: work on a clone; repeatedly give a
 * randomly picked exit-able parked car a still-unused same-length token,
 * preferring active colours with the most exposed grains, then tap it.
 * Because tokens are only re-dealt, never fabricated, every reachable win
 * is a legal shuffle plan. Returns null when no restart finds a plan.
 */
export function planShuffle(
    game: Game,
    rng: () => number,
    restarts = 4,
): RecolorPlan | null {
    const parkedAtCall = game.cars.filter(c => c.state === 'parked');
    if (parkedAtCall.length < 2) return null;
    if (new Set(parkedAtCall.map(c => c.color)).size < 2) return null;

    for (let r = 0; r < restarts; r++) {
        const sim = game.clone();
        sim.drainEvents();
        const tokensByLen: Token[][] = [[], [], [], []];
        parkedAtCall.forEach(c => tokensByLen[c.len].push({
            len: c.len,
            color: c.color,
            capacity: c.capacity,
        }));
        const assign = new Map<number, Token>();
        const taps: number[] = [];
        let ok = true;

        while (true) {
            settle(sim);
            sim.drainEvents();
            if (sim.status === 'won') break;
            if (sim.status === 'jammed') { ok = false; break; }
            const candidates = sim.cars
                .filter(c => c.state === 'parked' && sim.probeTap(c.id).kind === 'exit')
                .map(c => c.id);
            if (candidates.length === 0) { ok = false; break; }
            const active = sim.picture.activeColors();
            const candidateLengths = [false, false, false, false];
            candidates.forEach(id => { candidateLengths[sim.cars[id].len] = true; });
            const usableTokens: Token[] = [];
            const activeTokens: Token[] = [];
            for (let len = 1; len <= 3; len++) {
                if (!candidateLengths[len]) continue;
                tokensByLen[len].forEach(t => {
                    usableTokens.push(t);
                    if (active.has(t.color)) activeTokens.push(t);
                });
            }
            if (usableTokens.length === 0 && sim.spotsHeld >= sim.roadCapacity) {
                ok = false;
                break;
            }
            let token: Token;
            if (activeTokens.length === 0) {
                token = usableTokens[Math.floor(rng() * usableTokens.length)];
            } else {
                // Prefer the active colour with the most grains exposed.
                const counts = new Map<string, number>();
                for (let c = 0; c < sim.picture.w; c++) {
                    const col = sim.picture.exposedColor(c);
                    if (col !== null) counts.set(col, (counts.get(col) ?? 0) + 1);
                }
                let best = -1;
                let bestColors: string[] = [];
                for (const t of activeTokens) {
                    const n = counts.get(t.color) ?? 0;
                    if (n > best) { best = n; bestColors = [t.color]; }
                    else if (n === best) bestColors.push(t.color);
                }
                const pool = activeTokens.filter(t => bestColors.includes(t.color));
                token = pool[Math.floor(rng() * pool.length)];
            }
            const tokenPool = tokensByLen[token.len];
            tokenPool.splice(tokenPool.indexOf(token), 1);
            const sameLengthCandidates = candidates.filter(id => sim.cars[id].len === token.len);
            const id = sameLengthCandidates[Math.floor(rng() * sameLengthCandidates.length)];
            const car = sim.cars[id];
            car.color = token.color;
            car.capacity = token.capacity;
            assign.set(id, token);
            sim.tap(id);
            taps.push(id);
        }

        if (!ok) continue;
        // A win implies every parked car exited, so every token was dealt.
        const tokensLeft = tokensByLen.reduce((sum, pool) => sum + pool.length, 0);
        if (tokensLeft !== 0 || assign.size !== parkedAtCall.length) continue;
        const plan: RecolorPlan = {
            assign: parkedAtCall.map(c => {
                const t = assign.get(c.id)!;
                return { id: c.id, color: t.color, capacity: t.capacity };
            }),
            taps,
        };
        // A no-op plan (each car keeps its own token) is not a shuffle.
        const differs = plan.assign.some(a =>
            a.color !== game.cars[a.id].color || a.capacity !== game.cars[a.id].capacity);
        if (differs) return plan;
    }
    return null;
}
