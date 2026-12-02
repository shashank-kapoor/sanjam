// One-level generator: art + backward lot + colour assignment + swap search.
// Deterministic for a given level id (seeds derive from it).
// Runs under `node --import tools/ts-esm.mjs` so the TS core is importable.

import { Game } from '../../assets/core/Game.ts';
import { solve } from '../../assets/core/Solver.ts';
import { validateLevel } from '../../assets/core/Level.ts';
import { encodeRle } from '../../assets/core/SandGrid.ts';
import {
    computeScore, measureDifficulty, mulberry32, playout,
} from '../../assets/core/Difficulty.ts';
import { generateScene } from '../art/index.mjs';
import { genLot, genLotDense } from './lot.mjs';
import { curveTarget } from './curve.mjs';

const ALL_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white'];
const SOLVER_BUDGET = 3000;
const MAX_ATTEMPTS = 12;
const MAX_SWAP_EVALS = 30;
const n109or119 = (id) => id === 109 || id === 119;

function pickColorSet(rng, n) {
    for (let tries = 0; tries < 60; tries++) {
        const bag = ALL_COLORS.slice();
        for (let i = bag.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        const set = bag.slice(0, n);
        if (n <= 4) {
            // avoid {red,pink} both and {orange,yellow} both when colours <= 4
            const has = (c) => set.includes(c);
            if ((has('red') && has('pink')) || (has('orange') && has('yellow'))) continue;
        }
        return set;
    }
    return ALL_COLORS.slice(0, n);
}

/** Grain count per colour name from picture rows (letters). */
function countGrains(rows, palette) {
    const counts = new Map();
    for (const row of rows) for (const ch of row) {
        counts.set(palette[ch], (counts.get(palette[ch]) ?? 0) + 1);
    }
    return counts;
}

/** Mean cell depth (y, bottom = 0) per colour — for the baseline assignment. */
function meanDepth(rows, palette, h) {
    const sum = new Map(), n = new Map();
    rows.forEach((row, r) => {
        const y = h - 1 - r;
        for (const ch of row) {
            const c = palette[ch];
            sum.set(c, (sum.get(c) ?? 0) + y);
            n.set(c, (n.get(c) ?? 0) + 1);
        }
    });
    const out = new Map();
    for (const [c, s] of sum) out.set(c, s / n.get(c));
    return out;
}

/** Cheap search score: solver + 8 smart playouts; rEarly/pressure = 0. */
function cheapScore(level, fSmartRuns = 8) {
    const res = solve(new Game(level), { maxNodes: SOLVER_BUDGET });
    if (!res.solvable) return { solvable: false, jam: res.jamReachable, score: 10 };
    let jams = 0;
    for (let i = 0; i < fSmartRuns; i++) {
        if (playout(level, mulberry32(level.id * 1000 + i), true).status === 'jammed') jams++;
    }
    const cars = level.cars.length;
    const colours = new Set(level.cars.map(c => c.color)).size;
    const score = computeScore({ fSmart: jams / fSmartRuns, rEarly: 0, cars, colours, pressure: 0 });
    return { solvable: true, jam: res.jamReachable, score };
}

/**
 * Estimate the score terms cheapScore omits (rEarly + pressure), in score
 * points. Computed once per attempt so the swap search can steer at the
 * corrected target instead of overshooting the real one.
 */
function extrasEstimate(level) {
    let early = 0;
    const runs = 5;
    for (let i = 0; i < runs; i++) {
        const r = playout(level, mulberry32(level.id * 2000 + i), false);
        early += r.parkedLeft / r.totalCars;
    }
    const cap = level.roadCapacity ?? 5;
    const solvableAt = (c) => c >= 1 &&
        solve(new Game({ ...level, roadCapacity: c }), { maxNodes: SOLVER_BUDGET }).solvable;
    const ok1 = solvableAt(cap - 1);
    const ok2 = solvableAt(cap - 2);
    const pressure = ok2 ? 0 : ok1 ? 0.5 : 1;
    return 9 * 0.15 * (early / runs) + 9 * 0.15 * pressure;
}

/** Target car length per colour proportional to its share of the picture. */
function colourLengthQuotas(counts, totalLength) {
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    return [...counts.entries()].map(([c, grains]) => ({
        c,
        target: (grains / total) * totalLength,
    }));
}

function assignColours(cars, exitOrder, quotas, depth, hardFrac) {
    // colours ordered by mean depth (bottom = collected first).
    // The first `hardFrac` share of the exit order gets the DEEP colours
    // (collected last -> their cars wait on the road -> jams), the rest the
    // bottom colours (easy end). hardFrac 0 = fully easy, 1 = fully hard.
    const byDepth = quotas.slice().sort((a, b) => depth.get(a.c) - depth.get(b.c));
    const hardOrder = byDepth.slice().reverse();
    const rem = new Map(quotas.map(q => [q.c, q.target]));
    const carCounts = new Map(quotas.map(q => [q.c, 0]));
    const colors = new Array(cars.length);
    const n = exitOrder.length;
    if (quotas.length > n) throw new Error('not enough cars to assign every picture colour');
    const k = Math.round(hardFrac * n);
    for (let at = 0; at < n; at++) {
        const carId = exitOrder[at];
        const car = cars[carId];
        const hard = at < k;
        const preferred = hard ? hardOrder : byDepth;
        const missing = new Set(quotas.filter(q => carCounts.get(q.c) === 0).map(q => q.c));
        const choices = n - at <= missing.size
            ? preferred.filter(q => missing.has(q.c))
            : preferred;
        const selected = choices.find(q => rem.get(q.c) >= car.len - 0.5) ??
            choices.reduce((best, q) => rem.get(q.c) > rem.get(best.c) ? q : best);
        colors[carId] = selected.c;
        rem.set(selected.c, rem.get(selected.c) - car.len);
        carCounts.set(selected.c, carCounts.get(selected.c) + 1);
    }
    return colors;
}

function buildLevel(id, name, params, lot, scene, hardFrac) {
    const exitOrder = lot.cars.map((_, i) => lot.cars.length - 1 - i); // reverse placement
    const counts = countGrains(scene.rows, scene.palette);
    const totalLength = lot.cars.reduce((sum, car) => sum + car.len, 0);
    const quotas = colourLengthQuotas(counts, totalLength);
    const depth = meanDepth(scene.rows, scene.palette, scene.h);
    const colorsArr = assignColours(lot.cars, exitOrder, quotas, depth, hardFrac);
    const cars = lot.cars.map((c, i) => ({ ...c, color: colorsArr[i] }));
    return {
        id,
        name,
        grid: { w: params.w, h: params.h, blocked: lot.blocked },
        roadCapacity: params.roadCapacity,
        picture: { w: scene.w ?? 180, h: scene.h, palette: scene.palette, rle: encodeRle(scene.rows) },
        cars,
    };
}

/**
 * Swap-search colours of two cars toward `cheapTarget` (the level's target
 * minus the estimated rEarly/pressure terms). Half the proposals swap a car
 * early in the exit order with one late — the highest-leverage change for
 * fSmart. `exitOrder[0]` leaves first (it is the highest car index).
 */
function harden(level, cheapTarget, rng, score0, exitOrder) {
    let best = score0;
    let evals = 0;
    let stale = 0;
    const cars = level.cars;
    const n = exitOrder.length;
    const early = exitOrder.slice(0, Math.ceil(n / 3));
    const late = exitOrder.slice(Math.floor((2 * n) / 3));
    while (evals < MAX_SWAP_EVALS && stale < 12 && Math.abs(best.score - cheapTarget) > 0.6) {
        evals++;
        let pairs = [];
        if (evals % 2 === 0 && early.length > 0 && late.length > 0) {
            early.forEach(i => late.forEach(j => {
                if (cars[i].len === cars[j].len && cars[i].color !== cars[j].color) pairs.push([i, j]);
            }));
        }
        if (pairs.length === 0) {
            for (let i = 0; i < cars.length; i++) {
                for (let j = i + 1; j < cars.length; j++) {
                    if (cars[i].len === cars[j].len && cars[i].color !== cars[j].color) pairs.push([i, j]);
                }
            }
        }
        if (pairs.length === 0) break;
        const [i, j] = pairs[Math.floor(rng() * pairs.length)];
        [cars[i].color, cars[j].color] = [cars[j].color, cars[i].color];
        const errs = validateLevel(level);
        const s = errs.length === 0 ? cheapScore(level) : { solvable: false, score: 10 };
        if (s.solvable && Math.abs(s.score - cheapTarget) < Math.abs(best.score - cheapTarget)) {
            best = s;
            stale = 0;
        } else {
            stale++;
            [cars[i].color, cars[j].color] = [cars[j].color, cars[i].color];
        }
    }
    return best;
}

/**
 * Generate level `id` (11..100). Returns { level, meta, attempts, flagged }
 * or null when no solvable+jamReachable candidate was found.
 */
export function genLevel(id) {
    const { target, params } = curveTarget(id);
    // The 101-120 band gets a deeper retry budget: dense lots more often
    // fail solvability outright (see the level-119 failure at 12 attempts).
    const maxAttempts = id >= 101 ? MAX_ATTEMPTS * 2 : MAX_ATTEMPTS;
    let bestCand = null;
    let attempts = 0;

    for (attempts = 1; attempts <= maxAttempts; attempts++) {
        const seed = id * 7919 + attempts * 104729;
        const rng = mulberry32(seed);
        const p = { ...params };
        const wide = id >= 101;
        const fillCap = p.fillCap ?? 0.75;
        // nudge carCount +-20% and capacity on retries
        if (attempts > 1) {
            p.carCount = Math.max(wide ? p.minCars : 6, Math.min(Math.floor(p.w * p.h * fillCap),
                Math.round(params.carCount * (0.8 + 0.4 * rng()))));
            if (attempts % 3 === 0) p.roadCapacity = params.roadCapacity + (attempts % 2 === 0 ? 1 : -1);
            if (p.roadCapacity < 4) p.roadCapacity = 4;
        }
        if (wide) {
            // spec: capacity is 5 on the whole 101-120 band; the 109/119
            // spikes try 4 first and fall back to 5 after six attempts.
            p.roadCapacity = n109or119(id) ? (attempts <= 6 ? 4 : 5) : 5;
        }
        if (wide) {
            p.blocked = p.blockedMin + Math.floor(rng() * (p.blockedMax - p.blockedMin + 1));
        }
        const colors = pickColorSet(rng, p.colours);
        const scene = wide
            ? generateScene(seed ^ 0x5eed, colors, { wide: true, minShare: 0.012, minRegions: p.minRegions })
            : generateScene(seed ^ 0x5eed, colors);
        if (wide && (scene.h < p.picHMin || scene.h > p.picHMax || scene.regions < p.minRegions)) continue;
        const lot = wide
            ? genLotDense(seed ^ 0x10b, {
                w: p.w, h: p.h, carCount: p.carCount,
                len2Share: p.len2Share, len3Share: p.len3Share,
                diagShare: p.diagShare, blocked: p.blocked, fillCap,
            })
            : genLot(seed ^ 0x10b, {
                w: p.w, h: p.h, carCount: p.carCount,
                len2Share: p.len2Share, len3Share: p.len3Share,
                diagShare: p.diagShare, blocked: p.blocked,
            });
        if (!lot) continue;
        if (wide && lot.cars.length < p.minCars) continue;
        // Baseline hardness scales with the target (u in 0..1); retries ramp
        // it up since undershooting is the common failure.
        const u = wide ? (target - 7.2) / 2.3 : (target - 1.5) / 7.5;
        const hardFrac = Math.min(1, u * Math.min(1.6, 0.7 + attempts * 0.12));
        const level = buildLevel(id, `${scene.family} ${id}`, p, lot, scene, hardFrac);
        if (validateLevel(level).length > 0) continue;
        let s = cheapScore(level);
        // Steer the cheap score at the target minus the rEarly/pressure
        // terms it ignores, so the full score doesn't overshoot.
        const cheapTarget = Math.max(1, target - extrasEstimate(level));
        if (s.solvable && Math.abs(s.score - cheapTarget) > 0.6) {
            const exitOrder = lot.cars.map((_, i) => lot.cars.length - 1 - i);
            s = harden(level, cheapTarget, rng, s, exitOrder);
        }
        if (s.solvable && s.jam) {
            // Cheap score within tolerance (or the best solvable+jam seen):
            // the FULL score is computed once and decides acceptance.
            const inTol = Math.abs(s.score - cheapTarget) <= 0.6;
            if (inTol || !bestCand) {
                const meta = fullMeta(id, level, {
                    family: scene.family, seed, target,
                });
                if (scene.regions !== undefined) meta.regions = scene.regions;
                if (!meta.solvable || !meta.jamReachable) continue;
                const diff = Math.abs(meta.difficulty - target);
                if (diff <= 0.6) return { level, meta, attempts, flagged: false };
                if (!bestCand || diff < bestCand.diff) {
                    bestCand = { level, meta, diff };
                }
            }
        }
    }

    if (!bestCand) return null;
    // closest solvable+jamReachable candidate — flagged, meta already computed
    bestCand.meta.flagged = true;
    return { level: bestCand.level, meta: bestCand.meta, attempts: maxAttempts, flagged: true };
}

/** Full difficulty measurement + meta for a built level.
 *  `opts.family`/`opts.target`/`opts.seed` are stored when given (generated
 *  levels); omitted for the hand-made ones. */
export function fullMeta(id, level, opts = {}) {
    const m = measureDifficulty(level);
    const res = solve(new Game(level), { maxNodes: 200000 });
    const meta = {
        difficulty: m.score,
        fSmart: Math.round(m.fSmart * 1000) / 1000,
        rEarly: Math.round(m.rEarly * 1000) / 1000,
        pressure: m.pressure,
        solverSlotsMin: m.solverSlotsMin,
        solvable: res.solvable,
        jamReachable: res.jamReachable,
        solverNodes: res.nodes,
        solution: res.taps,
    };
    if (opts.family !== undefined) meta.family = opts.family;
    if (opts.target !== undefined) meta.target = Math.round(opts.target * 10) / 10;
    if (opts.seed !== undefined) meta.seed = opts.seed;
    return meta;
}
