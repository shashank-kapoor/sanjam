import { describe, expect, it } from 'vitest';
import { Game } from '../assets/core/Game';
import { makeRng, planShuffle } from '../assets/core/Boosters';
import { loadBlueTrap, loadLevel, settle } from './helpers';

function replayPlan(levelId: number, pre: number[] = []): { g: Game; planTaps: number[] } {
    const g = new Game(loadLevel(levelId));
    for (const id of pre) {
        g.tap(id);
        settle(g);
    }
    const plan = planShuffle(g, makeRng(12345));
    expect(plan).not.toBeNull();
    const tokens = g.cars.filter(c => c.state === 'parked').map(c => ({
        len: c.len,
        color: c.color,
        capacity: c.capacity,
    }));
    for (const assignment of plan!.assign) {
        const car = g.cars[assignment.id];
        const tokenIndex = tokens.findIndex(token =>
            token.len === car.len &&
            token.color === assignment.color &&
            token.capacity === assignment.capacity);
        expect(tokenIndex).toBeGreaterThanOrEqual(0);
        tokens.splice(tokenIndex, 1);
    }
    const target = g.clone();
    target.applyRecolor(plan!.assign);
    for (const id of plan!.taps) {
        target.tap(id);
        settle(target);
    }
    settle(target);
    return { g: target, planTaps: plan!.taps };
}

describe('booster rules', () => {
    it('addRoadSpot raises road capacity once per attempt', () => {
        const g = new Game(loadBlueTrap());
        const cap = g.roadCapacity;
        expect(g.addRoadSpot()).toBe(true);
        expect(g.roadCapacity).toBe(cap + 1);
        expect(g.mutated).toBe(true);
        expect(g.addRoadSpot()).toBe(false); // cap 1 per attempt
        g.continueWithExtraSpot(); // jam continues are a separate pool
        expect(g.extraSpots).toBe(0); // not jammed -> continue refused
        const g2 = g.clone();
        expect(g2.roadCapacity).toBe(cap + 1);
        expect(g2.boosterSpots).toBe(1);
        expect(g2.mutated).toBe(true);
    });

    it('addRoadSpot refuses when the game is over', () => {
        const g = new Game(loadBlueTrap());
        g.status = 'won';
        expect(g.addRoadSpot()).toBe(false);
    });

    it('lift ignores blockers, needs a free road spot, car joins the road and collects', () => {
        const g = new Game(loadBlueTrap());
        // Find a parked car whose normal tap is blocked or has no room.
        const blocked = g.cars.find(c => g.probeTap(c.id).kind !== 'exit');
        expect(blocked).toBeDefined();
        expect(g.lift(blocked!.id)).toBe(true);
        expect(blocked!.state).toBe('exiting');
        expect(g.mutated).toBe(true);
        settle(g);
        expect(blocked!.state === 'onRoad' || blocked!.state === 'done').toBe(true);
        // And it collects / finishes like a normal road car.
        settle(g);
        expect(g.picture.grainsLeft).toBeLessThan(
            new Game(loadBlueTrap()).picture.grainsLeft,
        );
        // lift is not a path exit: a second parked car still needs a spot.
        expect(g.lift(9999)).toBe(false);
    });

    it('lift refuses when the road is full', () => {
        const g = new Game(loadBlueTrap());
        // Fill every road spot with liftable cars.
        const cap = g.roadCapacity;
        let lifted = 0;
        for (const c of g.cars) {
            if (lifted >= cap) break;
            if (g.lift(c.id)) lifted++;
        }
        expect(lifted).toBe(cap);
        const parked = g.cars.find(c => c.state === 'parked');
        if (parked) expect(g.lift(parked.id)).toBe(false);
    });

    it('swapColors swaps colour and capacity, preserving per-colour totals', () => {
        const g = new Game(loadLevel(2));
        const byColor = (gg: Game) => {
            const m = new Map<string, number>();
            for (const c of gg.cars) m.set(c.color, (m.get(c.color) ?? 0) + c.capacity);
            return m;
        };
        const before = byColor(g);
        const parked = g.cars.filter(c => c.state === 'parked');
        let a = parked[0], b = parked.find(c => c.len === a.len && c.color !== a.color);
        for (const car of parked) {
            const other = parked.find(c => c.len === car.len && c.color !== car.color);
            if (other) { a = car; b = other; break; }
        }
        expect(b).toBeDefined();
        const aCol = a!.color; const aCap = a!.capacity;
        const bCol = b!.color; const bCap = b!.capacity;
        expect(g.swapColors(a!.id, b!.id)).toBe(true);
        expect(a!.color).toBe(bCol);
        expect(a!.capacity).toBe(bCap);
        expect(b!.color).toBe(aCol);
        expect(b!.capacity).toBe(aCap);
        expect(byColor(g)).toEqual(before);
        expect(g.mutated).toBe(true);
        // invalid pairs rejected
        expect(g.swapColors(a!.id, a!.id)).toBe(false); // same car
        const c = g.cars.find(x => x.state === 'parked' && x.color === a!.color);
        if (c) expect(g.swapColors(a!.id, c.id)).toBe(false); // same colour
        const differentSize = parked.find(car =>
            car.len !== a!.len && car.color !== a!.color);
        expect(differentSize).toBeDefined();
        expect(g.swapColors(a!.id, differentSize!.id)).toBe(false);
    });

    it('applyRecolor validates the token multiset', () => {
        const g = new Game(loadLevel(2));
        const parked = g.cars.filter(c => c.state === 'parked');
        const plan = parked.map(c => ({ id: c.id, color: c.color, capacity: c.capacity }));
        // same multiset -> applies fine
        g.applyRecolor(plan);
        // wrong colour for one id -> mismatch
        const bad = parked.map(c => ({ id: c.id, color: 'zzzz', capacity: c.capacity }));
        expect(() => g.applyRecolor(bad)).toThrow();
        // wrong capacity -> mismatch
        const badCap = parked.map(c => ({ id: c.id, color: c.color, capacity: c.capacity + 1 }));
        expect(() => g.applyRecolor(badCap)).toThrow();
    });

    it('clone copies colour, boosterSpots and mutated', () => {
        const g = new Game(loadLevel(2));
        g.addRoadSpot();
        const parked = g.cars.filter(c => c.state === 'parked');
        const a = parked.find(car => parked.some(other =>
            car.id !== other.id && car.len === other.len && car.color !== other.color))!;
        const b = parked.find(car => car.len === a.len && car.color !== a.color)!;
        g.swapColors(a.id, b.id);
        const g2 = g.clone();
        expect(g2.cars[a.id].color).toBe(a.color);
        expect(g2.cars[a.id].capacity).toBe(a.capacity);
        expect(g2.boosterSpots).toBe(1);
        expect(g2.mutated).toBe(true);
    });
});

describe('planShuffle', () => {
    for (const levelId of [2, 10, 50, 100, 120]) {
        it(`returns a winning plan on level ${levelId} from fresh state`, () => {
            const { g } = replayPlan(levelId);
            expect(g.status).toBe('won');
        });
    }

    it('returns a winning plan mid-game on level 50', () => {
        const level = loadLevel(50);
        const pre = level.meta!.solution!.slice(0, 3);
        const { g } = replayPlan(50, pre);
        expect(g.status).toBe('won');
    });

    it('uses a non-collector token when level 9 has no active candidate token', () => {
        const game = new Game(loadLevel(9));
        for (const id of [9, 4, 8, 12]) {
            game.tap(id);
            settle(game);
        }
        const parked = game.cars.filter(c => c.state === 'parked');
        const candidates = parked.filter(c => game.probeTap(c.id).kind === 'exit');
        const candidateLengths = new Set(candidates.map(c => c.len));
        const active = game.picture.activeColors();
        expect(candidates.length).toBeGreaterThan(0);
        expect(game.spotsHeld).toBeLessThan(game.roadCapacity);
        expect(parked.some(c => candidateLengths.has(c.len) && active.has(c.color))).toBe(false);

        const plan = planShuffle(game, makeRng(1));
        expect(plan).not.toBeNull();
        const target = game.clone();
        target.applyRecolor(plan!.assign);
        let usesNonCollector = false;
        for (const id of plan!.taps) {
            if (!target.picture.activeColors().has(target.cars[id].color)) {
                usesNonCollector = true;
            }
            target.tap(id);
            settle(target);
        }
        expect(usesNonCollector).toBe(true);
        expect(target.status).toBe('won');
    });

    it('is deterministic for a given seed', () => {
        const g1 = new Game(loadLevel(50));
        const g2 = new Game(loadLevel(50));
        const p1 = planShuffle(g1, makeRng(777));
        const p2 = planShuffle(g2, makeRng(777));
        expect(p1).toEqual(p2);
    });

    it('returns null on trivial cases', () => {
        const g = new Game(loadLevel(2));
        // drain until only cars of one colour remain parked, or none
        while (g.cars.filter(c => c.state === 'parked').length > 1
            && new Set(g.cars.filter(c => c.state === 'parked').map(c => c.color)).size > 1
            && g.status === 'playing') {
            const id = g.cars.find(c => g.probeTap(c.id).kind === 'exit');
            if (!id) break;
            g.tap(id.id);
            settle(g);
        }
        const parked = g.cars.filter(c => c.state === 'parked');
        if (parked.length < 2 || new Set(parked.map(c => c.color)).size < 2) {
            expect(planShuffle(g, makeRng(1))).toBeNull();
        }
    });
});
