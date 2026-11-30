import { Game } from './Game';
import { solve } from './Solver';
import type { LevelSpec } from './types';

/** Seeded RNG (deterministic across platforms; no Math.random). */
export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const MAX_SETTLE_TICKS = 200000;
const MAX_MACRO_MOVES = 1000;

function settle(game: Game): void {
    let guard = 0;
    while (!game.settled && ++guard < MAX_SETTLE_TICKS) game.step();
}

/** Parked cars whose tap would be an 'exit' right now. */
function exitable(game: Game): number[] {
    const out: number[] = [];
    for (const car of game.cars) {
        if (car.state === 'parked' && game.probeTap(car.id).kind === 'exit') {
            out.push(car.id);
        }
    }
    return out;
}

export interface PlayoutResult {
    status: 'won' | 'jammed';
    /** Cars still parked when the playout ended (0 on a win). */
    parkedLeft: number;
    totalCars: number;
}

/**
 * One macro-move playout ending at 'won' or 'jammed'.
 * - smart: among exit-able cars prefer those whose colour is currently
 *   active in the sand's bottom row; pick uniformly within that set
 *   (uniformly among all exit-able cars when no active colour is around).
 * - random: uniformly among all exit-able cars.
 * When no car is exit-able the sim steps until the state changes or the
 * game ends (on-road cars may still finish or the jam matures).
 */
export function playout(level: LevelSpec, rng: () => number, smart: boolean): PlayoutResult {
    const game = new Game(level);
    const totalCars = game.cars.length;
    let moves = 0;
    while (game.status === 'playing' && moves++ < MAX_MACRO_MOVES) {
        settle(game);
        if (game.status !== 'playing') break;
        const ids = exitable(game);
        if (ids.length === 0) {
            // No parked car can leave: step until the state changes or ends.
            let guard = 0;
            while (game.status === 'playing' && exitable(game).length === 0 &&
                   ++guard < MAX_SETTLE_TICKS) {
                game.step();
            }
            game.drainEvents();
            continue;
        }
        let pick: number;
        if (smart) {
            const active = game.picture.activeColors();
            const matching = ids.filter(id => active.has(game.cars[id].color));
            const pool = matching.length > 0 ? matching : ids;
            pick = pool[Math.floor(rng() * pool.length)];
        } else {
            pick = ids[Math.floor(rng() * ids.length)];
        }
        game.tap(pick);
        game.drainEvents();
    }
    settle(game);
    const parkedLeft = game.status === 'jammed'
        ? game.cars.filter(c => c.state === 'parked').length
        : 0;
    return {
        status: game.status === 'jammed' ? 'jammed' : 'won',
        parkedLeft,
        totalCars,
    };
}

export interface DifficultyMetrics {
    solvable: boolean;
    jamReachable: boolean;
    nodes: number;
    fSmart: number;
    rEarly: number;
    carsNorm: number;
    colNorm: number;
    pressure: number;
    solverSlotsMin: number;
    score: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The scoring formula, pure — unit-testable on stubbed inputs. */
export function computeScore(m: {
    fSmart: number;
    rEarly: number;
    cars: number;
    colours: number;
    pressure: number;
}): number {
    const carsNorm = clamp((m.cars - 6) / 64, 0, 1);
    const colNorm = clamp((m.colours - 3) / 5, 0, 1);
    const s = 1 + 9 * (
        0.40 * m.fSmart + 0.15 * m.rEarly + 0.20 * carsNorm +
        0.10 * colNorm + 0.15 * m.pressure);
    return Math.round(clamp(s, 1, 10) * 10) / 10;
}

export interface MeasureOpts {
    maxNodes?: number;
    smartRuns?: number;
    randRuns?: number;
    /** Skip the cap-1/cap-2 pressure probes (cheap search evaluation). */
    skipPressure?: boolean;
}

/**
 * Measure a level's difficulty per the Phase-2 spec. Deterministic: playout
 * RNGs are seeded from level.id (smart: id*1000+i, random: id*2000+i).
 */
export function measureDifficulty(level: LevelSpec, opts: MeasureOpts = {}): DifficultyMetrics {
    const maxNodes = opts.maxNodes ?? 3000;
    const smartRuns = opts.smartRuns ?? 20;
    const randRuns = opts.randRuns ?? 10;

    const res = solve(new Game(level), { maxNodes });

    let jams = 0;
    for (let i = 0; i < smartRuns; i++) {
        if (playout(level, mulberry32(level.id * 1000 + i), true).status === 'jammed') jams++;
    }
    const fSmart = jams / smartRuns;

    let early = 0;
    for (let i = 0; i < randRuns; i++) {
        const r = playout(level, mulberry32(level.id * 2000 + i), false);
        early += r.parkedLeft / r.totalCars;
    }
    const rEarly = randRuns > 0 ? early / randRuns : 0;

    const cap = level.roadCapacity ?? 5;
    let pressure = 0;
    let solverSlotsMin = cap;
    if (!opts.skipPressure) {
        const solvableAt = (c: number): boolean => c >= 1 &&
            solve(new Game({ ...level, roadCapacity: c }), { maxNodes }).solvable;
        const ok1 = solvableAt(cap - 1);
        const ok2 = solvableAt(cap - 2);
        if (ok2) { solverSlotsMin = cap - 2; pressure = 0; }
        else if (ok1) { solverSlotsMin = cap - 1; pressure = 0.5; }
        else { solverSlotsMin = cap; pressure = 1; }
    }

    const cars = level.cars.length;
    const colours = new Set(level.cars.map(c => c.color)).size;
    const carsNorm = clamp((cars - 6) / 64, 0, 1);
    const colNorm = clamp((colours - 3) / 5, 0, 1);
    const score = computeScore({ fSmart, rEarly, cars, colours, pressure });

    return {
        solvable: res.solvable,
        jamReachable: res.jamReachable,
        nodes: res.nodes,
        fSmart,
        rEarly,
        carsNorm,
        colNorm,
        pressure,
        solverSlotsMin,
        score,
    };
}
