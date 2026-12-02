import { Board } from './Board';
import { columnCenterS, DEFAULT_CONFIG } from './config';
import type { GameConfig } from './config';
import { assignCapacities, validateLevel } from './Level';
import { Picture } from './Picture';
import type { CarSpec, CarState, Dir, GameEvent, GameStatus, LevelSpec, TapResult } from './types';

export interface Car {
    id: number;
    x: number;
    y: number;
    len: number;
    dir: Dir;
    color: string;
    state: CarState;
    /** Grains currently held. */
    load: number;
    /** Max grains this car can hold (mutable: recolor boosters rewrite it). */
    capacity: number;
    /** Road loop param in [0,1). Only while onRoad. */
    s: number;
    /** Tick at which an exiting car reaches the road entrance. */
    exitAtTick: number;
}

export class Game {
    readonly level: LevelSpec;
    readonly cfg: GameConfig;
    readonly board: Board;
    readonly picture: Picture;
    readonly cars: Car[] = [];

    status: GameStatus = 'playing';
    /** Elapsed sim ticks. */
    tick = 0;
    /** Ticks since the last collect event (for settle detection). */
    ticksSinceCollect = 0;
    readonly ticksPerLap: number;
    /** Ticks the jam condition has held continuously. */
    jamTicks = 0;
    continuesUsed = 0;
    extraSpots = 0;
    /** Road spots granted by the 'spot' booster (separate from jam continues). */
    boosterSpots = 0;
    /** True once any booster mutated this game (stats/analytics guard). */
    mutated = false;

    private acc = 0;
    private readonly baseCapacity: number;
    private readonly exitTicks: number;
    /** Exiting car ids in tap order; head joins the road when due and the entrance is clear. */
    private readonly exitQueue: number[] = [];
    private readonly events: GameEvent[] = [];
    private readonly finishedColors = new Set<string>();

    constructor(level: LevelSpec, cfg: GameConfig = DEFAULT_CONFIG, sharedPicture?: Picture) {
        // Clones pass the parent's picture: the level was already validated.
        const errors = sharedPicture ? [] : validateLevel(level);
        if (errors.length > 0) {
            throw new Error(`invalid level ${level.id}: ${errors.join('; ')}`);
        }
        this.level = level;
        this.cfg = cfg;
        this.ticksPerLap = Math.round(cfg.lapTime / cfg.tick);
        this.exitTicks = Math.max(1, Math.round(cfg.exitToRoadTime / cfg.tick));
        this.baseCapacity = level.roadCapacity ?? cfg.defaultRoadCapacity;
        this.board = new Board(level.grid);
        this.picture = sharedPicture
            ? sharedPicture.clone()
            : Picture.fromSpec(level.picture, cfg.riseMinDrop);
        const caps = assignCapacities(level, this.picture);
        level.cars.forEach((spec: CarSpec, i: number) => {
            const car: Car = {
                id: i, x: spec.x, y: spec.y, len: spec.len, dir: spec.dir,
                color: spec.color, state: 'parked', load: 0,
                capacity: caps[i], s: 0, exitAtTick: 0,
            };
            this.cars.push(car);
            this.board.park(i, car.x, car.y, car.len, car.dir);
        });
    }

    get roadCapacity(): number {
        return this.baseCapacity + this.extraSpots + this.boosterSpots;
    }

    /** Road spots held = cars exiting + on the road. */
    get spotsHeld(): number {
        let n = 0;
        for (const car of this.cars) {
            if (car.state === 'exiting' || car.state === 'onRoad') n++;
        }
        return n;
    }

    get onRoadCars(): Car[] {
        return this.cars.filter(c => c.state === 'onRoad');
    }

    /** Dry-run tap: same checks as tap() but no mutation. Used by the solver. */
    probeTap(carId: number): TapResult {
        const car = this.cars[carId];
        if (!car || car.state !== 'parked' || this.status !== 'playing') {
            return { kind: 'ignored' };
        }
        const path = this.board.pathCheck(car.x, car.y, car.len, car.dir);
        if (path.blocked) return { kind: 'bump', cells: path.cells, blockerId: path.blockerId };
        if (this.spotsHeld >= this.roadCapacity) return { kind: 'noRoom' };
        return { kind: 'exit', cells: path.cells };
    }

    tap(carId: number): TapResult {
        const result = this.probeTap(carId);
        if (result.kind !== 'exit') return result;
        const car = this.cars[carId];
        car.state = 'exiting';
        car.exitAtTick = this.tick + this.exitTicks;
        this.board.free(carId);
        this.exitQueue.push(carId);
        return result;
    }

    /** Advance the sim by dt seconds using a fixed-tick accumulator. */
    advance(dtSeconds: number): void {
        this.acc += dtSeconds;
        const tick = this.cfg.tick;
        while (this.acc >= tick) {
            this.acc -= tick;
            this.step();
        }
    }

    /** Advance exactly one fixed tick. */
    step(): void {
        this.tick++;
        if (this.status !== 'playing') {
            this.ticksSinceCollect++;
            return;
        }

        // 1. Exiting cars merge onto the road in tap order at s = 0,
        //    only while no on-road car sits at s < minGap.
        while (this.exitQueue.length > 0) {
            const id = this.exitQueue[0];
            const car = this.cars[id];
            if (car.exitAtTick > this.tick) break;
            if (this.entranceBlocked()) break;
            this.exitQueue.shift();
            car.state = 'onRoad';
            car.s = 0;
            // A fresh car needs a full lap to prove it can't collect.
            this.ticksSinceCollect = 0;
            this.events.push({ type: 'joined', carId: id });
        }

        // 2. Move on-road cars front-first (larger s first) and collect.
        const ds = this.cfg.tick / this.cfg.lapTime;
        const ordered = this.onRoadCars.slice().sort((a, b) => b.s - a.s);
        for (const car of ordered) {
            const sPrev = car.s;
            let sNew = sPrev + ds;
            const spans: Array<[number, number]> = [];
            if (sNew >= 1) {
                spans.push([sPrev, 1]);
                sNew -= 1;
                spans.push([0, sNew]);
            } else {
                spans.push([sPrev, sNew]);
            }
            car.s = sNew;
            for (const [a, b] of spans) {
                const [c0, c1] = this.columnRange(a, b);
                for (let c = c0; c <= c1; c++) {
                    const sc = columnCenterS(c, this.picture.w, this.cfg);
                    if (sc > a && sc <= b) this.crossColumn(car, c);
                    if (car.state !== 'onRoad') break;
                }
                if (car.state !== 'onRoad') break;
            }
        }

        this.ticksSinceCollect++;

        // 3. Win is checked before jam.
        if (this.picture.grainsLeft === 0) {
            this.status = 'won';
            this.events.push({ type: 'win' });
            return;
        }

        // 4. Jam: road full, every holder on the road, no holder color active,
        //    held continuously for one full lap of ticks.
        if (this.jamCondition()) {
            this.jamTicks++;
            if (this.jamTicks >= this.ticksPerLap) {
                this.status = 'jammed';
                this.events.push({ type: 'jam' });
            }
        } else {
            this.jamTicks = 0;
        }
    }

    /**
     * Index range of columns whose center s lies in (a, b], computed by
     * inverting columnCenterS (padded by one column against FP edges; the
     * per-column check below stays the exact predicate).
     */
    private columnRange(a: number, b: number): [number, number] {
        const w = this.picture.w;
        const span = this.cfg.roadEnd - this.cfg.roadStart;
        const cOf = (s: number): number => (s - this.cfg.roadStart) * w / span - 0.5;
        const lo = Math.floor(cOf(a)) + 1;
        const hi = Math.floor(cOf(b));
        return [Math.max(0, lo - 1), Math.min(w - 1, hi + 1)];
    }

    private entranceBlocked(): boolean {
        for (const car of this.cars) {
            if (car.state === 'onRoad' && car.s < this.cfg.minGap) return true;
        }
        return false;
    }

    private crossColumn(car: Car, c: number): void {
        if (car.load >= car.capacity) {
            this.finishCar(car);
            return;
        }
        if (this.picture.exposedColor(c) !== car.color) return;
        const limit = this.level.takePerColumn ?? this.cfg.takePerColumn;
        let count = 0;
        while (
            count < limit
            && car.load < car.capacity
            && this.picture.exposedColor(c) === car.color
        ) {
            this.picture.take(c);
            car.load++;
            count++;
            this.ticksSinceCollect = 0;
        }
        this.events.push({ type: 'collect', carId: car.id, col: c, color: car.color, count });
        if (this.picture.grainsLeftOfColor(car.color) === 0 && !this.finishedColors.has(car.color)) {
            this.finishedColors.add(car.color);
            this.events.push({ type: 'colorDone', color: car.color });
        }
        if (car.load >= car.capacity) this.finishCar(car);
    }

    private finishCar(car: Car): void {
        car.state = 'done';
        this.events.push({ type: 'carDone', carId: car.id });
    }

    private jamCondition(): boolean {
        if (this.spotsHeld < this.roadCapacity) return false;
        const active = this.picture.activeColors();
        for (const car of this.cars) {
            if (car.state === 'exiting') return false;
            if (car.state === 'onRoad' && active.has(car.color)) return false;
        }
        return true;
    }

    /** 'spot' booster: +1 road spot for this level, once per attempt. */
    addRoadSpot(): boolean {
        if (this.status !== 'playing' || this.boosterSpots >= 1) return false;
        this.boosterSpots++;
        this.mutated = true;
        return true;
    }

    /**
     * 'lift' booster: a parked car leaves for the road exactly like a
     * successful exit tap, ignoring the path check. Needs a free road spot.
     */
    lift(carId: number): boolean {
        const car = this.cars[carId];
        if (!car || car.state !== 'parked' || this.status !== 'playing') return false;
        if (this.spotsHeld >= this.roadCapacity) return false;
        car.state = 'exiting';
        car.exitAtTick = this.tick + this.exitTicks;
        this.board.free(carId);
        this.exitQueue.push(carId);
        this.mutated = true;
        return true;
    }

    /**
     * 'swap' booster: trade the colours of two parked cars of equal length.
     * Capacities move with the colour token, so each car keeps its size class.
     */
    swapColors(aId: number, bId: number): boolean {
        const a = this.cars[aId];
        const b = this.cars[bId];
        if (aId === bId || !a || !b || this.status !== 'playing') return false;
        if (a.state !== 'parked' || b.state !== 'parked' ||
            a.len !== b.len || a.color === b.color) return false;
        [a.color, b.color] = [b.color, a.color];
        [a.capacity, b.capacity] = [b.capacity, a.capacity];
        this.mutated = true;
        return true;
    }

    /**
     * Applies a recolor plan to the listed parked cars. Throws when an id is
     * not parked or the (color,capacity) multiset over those ids differs
     * from the current one — a plan is a permutation, never a fabrication.
     */
    applyRecolor(assign: Array<{ id: number; color: string; capacity: number }>): void {
        const cur = new Map<string, number>();
        const nxt = new Map<string, number>();
        for (const a of assign) {
            const car = this.cars[a.id];
            if (!car || car.state !== 'parked') {
                throw new Error(`recolor: car ${a.id} is not parked`);
            }
            const kc = `${car.color}:${car.capacity}`;
            const kn = `${a.color}:${a.capacity}`;
            cur.set(kc, (cur.get(kc) ?? 0) + 1);
            nxt.set(kn, (nxt.get(kn) ?? 0) + 1);
        }
        if (cur.size !== nxt.size || Array.from(cur.entries()).some(([k, v]) => nxt.get(k) !== v)) {
            throw new Error('recolor: token multiset mismatch');
        }
        for (const a of assign) {
            const car = this.cars[a.id];
            car.color = a.color;
            car.capacity = a.capacity;
        }
        this.mutated = true;
    }

    /** Jam continue: +1 road spot, at most maxContinues per attempt. */
    continueWithExtraSpot(): boolean {
        if (this.status !== 'jammed' || this.continuesUsed >= this.cfg.maxContinues) return false;
        this.continuesUsed++;
        this.extraSpots++;
        this.status = 'playing';
        this.jamTicks = 0;
        return true;
    }

    /**
     * Solver settle condition: no car is exiting and either the game has
     * ended or a full lap of ticks has passed with no collect (and no
     * pending jam — a held jam condition always matures into 'jammed').
     */
    get settled(): boolean {
        for (const c of this.cars) if (c.state === 'exiting') return false;
        if (this.status !== 'playing') return true;
        return this.ticksSinceCollect >= this.ticksPerLap && !this.jamCondition();
    }

    drainEvents(): GameEvent[] {
        const out = this.events.slice();
        this.events.length = 0;
        return out;
    }

    clone(): Game {
        // sharedPicture -> the new game shares the immutable column data
        // and gets its own copy of taken + the counters.
        const g = new Game(this.level, this.cfg, this.picture);
        g.tick = this.tick;
        g.acc = this.acc;
        g.ticksSinceCollect = this.ticksSinceCollect;
        g.jamTicks = this.jamTicks;
        g.continuesUsed = this.continuesUsed;
        g.extraSpots = this.extraSpots;
        g.boosterSpots = this.boosterSpots;
        g.mutated = this.mutated;
        g.status = this.status;
        this.finishedColors.forEach(c => g.finishedColors.add(c));
        for (const src of this.cars) {
            const dst = g.cars[src.id];
            dst.state = src.state;
            dst.load = src.load;
            // Colour and capacity may have been rewritten by boosters; the
            // shared picture is already drained, so both must be copied,
            // not recomputed.
            dst.color = src.color;
            dst.capacity = src.capacity;
            dst.s = src.s;
            dst.exitAtTick = src.exitAtTick;
            if (src.state !== 'parked') g.board.free(src.id);
        }
        g.exitQueue.push(...this.exitQueue);
        g.events.push(...this.events);
        return g;
    }
}
