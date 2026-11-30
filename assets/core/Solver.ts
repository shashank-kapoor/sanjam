import { Game } from './Game';

export interface SolveResult {
    solvable: boolean;
    /** Car ids in tap order that win the level (empty when unsolvable). */
    taps: number[];
    /** Settled states explored (both search passes share the counter). */
    nodes: number;
    /** True when some explored branch reaches a jammed state. */
    jamReachable: boolean;
}

export interface SolveOpts {
    maxNodes?: number;
}

const DEFAULT_MAX_NODES = 200000;
const MAX_SETTLE_TICKS = 200000;

/**
 * Step until the state is settled: no car is exiting and either the game
 * ended or a full lap of ticks passed with no collect event (the road is
 * then in a deterministic steady loop).
 */
export function settle(game: Game): void {
    let guard = 0;
    while (!game.settled) {
        game.step();
        if (++guard > MAX_SETTLE_TICKS) return;
    }
}

/**
 * Memoization key for a settled state: car states+loads plus the sand grid.
 * `serial` is included explicitly: two identical grids reached through a
 * different number of removals make different future rise choices.
 */
function stateKey(game: Game): string {
    let k = game.status + '|';
    for (const car of game.cars) {
        // Colour prefix included: boosters can rewrite car colours, and the
        // memo key must distinguish recoloured states.
        k += car.state[0] + car.load + car.color.slice(0, 2) + ',';
    }
    const g = game.picture.grid;
    k += '|' + g.hash() + ',' + g.serial;
    return k;
}

/** Parked cars whose tap would be an exit, active colors first. */
function exitCandidates(game: Game, activeFirst: boolean): number[] {
    const active = game.picture.activeColors();
    const good: number[] = [];
    const bad: number[] = [];
    for (const car of game.cars) {
        if (game.probeTap(car.id).kind === 'exit') {
            (active.has(car.color) ? good : bad).push(car.id);
        }
    }
    return activeFirst ? good.concat(bad) : bad.concat(good);
}

/**
 * DFS over macro-moves: tap a parked car whose tap is 'exit', then step
 * until settled. For solvability, active-color cars are tried first.
 */
export function solve(game: Game, opts?: SolveOpts): SolveResult {
    const maxNodes = opts?.maxNodes ?? DEFAULT_MAX_NODES;
    const memo = new Set<string>();
    let nodes = 0;
    let jamSeen = false;
    let solvedTaps: number[] | null = null;

    const dfs = (g: Game, depth: number): number[] | null => {
        if (solvedTaps !== null || nodes >= maxNodes) return null;
        settle(g);
        nodes++;
        if (g.status === 'won') return [];
        if (g.status === 'jammed') { jamSeen = true; return null; }
        const key = stateKey(g);
        if (memo.has(key)) return null;
        memo.add(key);
        for (const id of exitCandidates(g, true)) {
            const next = g.clone();
            next.tap(id);
            next.drainEvents();
            const sub = dfs(next, depth + 1);
            if (sub !== null) {
                const taps = [id, ...sub];
                if (depth === 0) solvedTaps = taps;
                return taps;
            }
        }
        return null;
    };

    const found = dfs(game.clone(), 0);
    const solvable = found !== null || (game.status === 'won');
    const taps = found ?? (solvable ? [] : []);

    // Jam reachability: if the solve pass already saw a jam, done; otherwise
    // run a dedicated pass that explores every branch (fresh memo) looking
    // for a jammed settled state.
    if (!jamSeen && nodes < maxNodes) {
        const jamMemo = new Set<string>();
        const dfsJam = (g: Game): boolean => {
            if (jamSeen || nodes >= maxNodes) return false;
            settle(g);
            nodes++;
            if (g.status === 'jammed') { jamSeen = true; return true; }
            if (g.status === 'won') return false;
            const key = stateKey(g);
            if (jamMemo.has(key)) return false;
            jamMemo.add(key);
            for (const id of exitCandidates(g, false)) {
                const next = g.clone();
                next.tap(id);
                next.drainEvents();
                if (dfsJam(next)) return true;
            }
            return false;
        };
        dfsJam(game.clone());
    }

    return { solvable, taps, nodes, jamReachable: jamSeen };
}
