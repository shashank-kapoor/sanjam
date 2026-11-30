import { describe, expect, it } from 'vitest';
import { Game } from '../assets/core/Game';
import { loadBlueTrap, settle, snapshot } from './helpers';

// level_02 "The blue trap": cars 0 R up (blocked by 1), 1 Y van right (free),
// 2 B up (free trap), 3 B2 down (free trap). Road capacity 2.

describe('the blue trap (rules spec worked example)', () => {
    it('tapping R first bumps: blocked by the yellow van', () => {
        const g = new Game(loadBlueTrap());
        const res = g.tap(0);
        expect(res).toEqual({ kind: 'bump', cells: 0, blockerId: 1 });
    });

    it('winning order: Y, R, then B and B2 wins the level', () => {
        const g = new Game(loadBlueTrap());
        expect(g.tap(1)).toEqual({ kind: 'exit', cells: 2 });
        expect(g.tap(0)).toEqual({ kind: 'exit', cells: 2 });
        settle(g); // R fills and leaves; the van finishes its yellow too
        expect(g.cars[0].state).toBe('done');
        expect(g.cars[1].state).toBe('done');
        expect(g.tap(2).kind).toBe('exit');
        settle(g);
        expect(g.tap(3).kind).toBe('exit');
        settle(g);
        expect(g.status).toBe('won');
        expect(g.picture.grainsLeft).toBe(0);
    });

    it('trap order: B then Y jams the road', () => {
        const g = new Game(loadBlueTrap());
        g.tap(2);
        g.tap(1);
        g.advance(10); // cars join after 0.6 s, then one full quiet lap jams it
        expect(g.status).toBe('jammed');
        const jam = g.drainEvents().find(e => e.type === 'jam');
        expect(jam).toBeTruthy();
    });

    it('tapping with the road full is a free noRoom', () => {
        const g = new Game(loadBlueTrap());
        g.tap(2);
        g.tap(1);
        expect(g.spotsHeld).toBe(2);
        expect(g.tap(0)).toEqual({ kind: 'noRoom' });
        expect(g.tap(3)).toEqual({ kind: 'noRoom' });
        // still parked and untouched
        expect(g.cars[0].state).toBe('parked');
        expect(g.cars[3].state).toBe('parked');
    });

    it('tapping an exiting or on-road car is ignored', () => {
        const g = new Game(loadBlueTrap());
        g.tap(1);
        expect(g.tap(1)).toEqual({ kind: 'ignored' }); // exiting
        g.advance(1); // now on the road
        expect(g.cars[1].state).toBe('onRoad');
        expect(g.tap(1)).toEqual({ kind: 'ignored' });
    });
});

describe('win and continue', () => {
    it('win is reported (checked before jam) when the picture empties', () => {
        const g = new Game(loadBlueTrap());
        g.tap(1);
        g.tap(0);
        settle(g);
        g.tap(2);
        settle(g); // B2 must finish before the road has a free spot
        g.tap(3);
        settle(g);
        expect(g.status).toBe('won');
        const events = g.drainEvents();
        expect(events.some(e => e.type === 'jam')).toBe(false);
        expect(events.some(e => e.type === 'win')).toBe(true);
    });

    it('continueWithExtraSpot adds a spot and is capped at 2', () => {
        const g = new Game(loadBlueTrap());
        g.tap(2);
        g.tap(1);
        g.advance(10);
        expect(g.status).toBe('jammed');
        expect(g.continueWithExtraSpot()).toBe(true);
        expect(g.status).toBe('playing');
        expect(g.roadCapacity).toBe(3);

        // Jam again: send the second blue car, then wait for a full lap.
        g.tap(3);
        g.advance(10);
        expect(g.status).toBe('jammed');
        expect(g.continueWithExtraSpot()).toBe(true);
        expect(g.roadCapacity).toBe(4);

        // Third continue is refused.
        expect(g.continueWithExtraSpot()).toBe(false);
        // And only when jammed.
        const g2 = new Game(loadBlueTrap());
        expect(g2.continueWithExtraSpot()).toBe(false);
    });
});

describe('sim details', () => {
    it('reserves the road spot at tap time and joins ~0.6 s later', () => {
        const g = new Game(loadBlueTrap());
        g.tap(1);
        expect(g.spotsHeld).toBe(1);
        expect(g.cars[1].state).toBe('exiting');
        g.drainEvents();
        g.advance(0.5);
        expect(g.cars[1].state).toBe('exiting');
        g.advance(0.2);
        expect(g.cars[1].state).toBe('onRoad');
        const joined = g.drainEvents().find(e => e.type === 'joined');
        expect(joined).toEqual({ type: 'joined', carId: 1 });
    });

    it('emits collect / carDone / colorDone events', () => {
        const g = new Game(loadBlueTrap());
        g.tap(0); // R bumps... need Y first
        g.tap(1);
        g.tap(0);
        let collect = 0, carDone = 0, colorDone = 0;
        const count = (): void => {
            for (const e of g.drainEvents()) {
                if (e.type === 'collect') collect++;
                if (e.type === 'carDone') carDone++;
                if (e.type === 'colorDone') colorDone++;
            }
        };
        settle(g); count();
        g.tap(2); settle(g); count();
        g.tap(3); settle(g); count();
        expect(collect).toBeGreaterThan(0);
        expect(carDone).toBe(4);
        expect(colorDone).toBe(3); // red, yellow and blue each run out
    });

    it('is deterministic: same taps at same ticks give identical state', () => {
        const a = new Game(loadBlueTrap());
        const b = new Game(loadBlueTrap());
        const script: Array<[number, number | null]> = [
            [0, 1], [10, 0], [300, null], [400, 2], [450, 3], [1000, null],
        ];
        for (const [tick, tap] of script) {
            while (a.tick < tick) { a.step(); b.step(); }
            if (tap !== null) {
                expect(a.tap(tap)).toEqual(b.tap(tap));
            }
        }
        while (a.tick < 2000) { a.step(); b.step(); }
        expect(snapshot(a)).toBe(snapshot(b));
    });

    it('settled states park: solve-relevant fields hold after quiet lap', () => {
        const g = new Game(loadBlueTrap());
        g.tap(2);
        g.tap(1);
        settle(g);
        expect(g.status).toBe('jammed');
    });
});
