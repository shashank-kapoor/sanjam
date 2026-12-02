import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import type { Car, Game } from '../core/Game';
import { roadX } from '../core/config';
import { makeCarNode, setCarDir, type CarParts } from './CarView';
import { makeSprite, spriteFrame } from './sprites';
import { darken, DESIGN_W, makeGameLabel, makeLabel, makeNode } from './ui';

type Anim = (dt: number) => boolean;

const ROAD_BG = new Color(0xd9, 0xd6, 0xcf, 255);
const ROAD_EDGE = new Color(0xc9, 0xc6, 0xc0, 255);
const DASH = new Color(0xff, 0xff, 0xff, 200);
const CELL = 72; // design px per len unit

interface RC {
    parts: CarParts;
    pill: Node;
    pillG: Graphics;
    pillLbl: Label;
    tint: Color;
    wob: number;
    jammed: boolean;
    leaving: boolean;
    /** Holding on the road after carDone until its grains have landed. */
    held: boolean;
    holdT: number;
    id: number;
    cap: number;
    /** On-road visual length (design px) for the grain-landing footprint. */
    visLen: number;
}

export class RoadView {
    readonly node: Node;
    private readonly bg: Node;
    private carLayer: Node | null = null;
    private fxLayer: Node | null = null;
    private counter: Node | null = null;
    private counterBg: Sprite | null = null;
    private counterLbl: Label | null = null;
    private counterN = 0;
    private counterCap = 0;
    private flashT = 0;
    private jammed = false;
    private readonly g: Graphics;
    private readonly rcMap = new Map<number, RC>();
    private readonly fx = new Set<Anim>();
    private dashPhase = 0;
    private readonly zoneH: number;
    /** Injected by GameRoot: replay backlog + airborne grains per car. */
    pendingFor: ((carId: number) => number) | null = null;
    /** Injected by GameRoot: visual fill fraction from landed grains. */
    landedFrac: ((carId: number) => number) | null = null;

    constructor(parent: Node, zoneH: number) {
        this.zoneH = zoneH;
        this.node = makeNode('Road', parent, 0, 0, DESIGN_W, zoneH);
        this.bg = makeNode('Bg', this.node, 0, 0, DESIGN_W, zoneH);
        this.g = this.bg.addComponent(Graphics);
    }

    /** Car/fx/counter layers are created here so they sit above the fall strip. */
    clear(): void {
        if (!this.carLayer) {
            this.carLayer = makeNode('Cars', this.node, 0, 0, DESIGN_W, this.zoneH);
            this.fxLayer = makeNode('Fx', this.node, 0, 0, DESIGN_W, this.zoneH);
            this.counter = makeNode('Counter', this.node, DESIGN_W / 2 - 86, 0, 140, 60);
            this.counterBg = makeSprite(this.counter, 'Bg', 'pill_dark', 140, 60, Sprite.Type.SLICED).sprite;
            this.counterLbl = makeGameLabel(this.counter, '0/0', 30, { surface: 'dark' });
        }
        this.carLayer.destroyAllChildren();
        this.fxLayer!.destroyAllChildren();
        this.rcMap.clear();
        this.fx.clear();
        this.jammed = false;
        this.flashT = 0;
        this.drawCounter();
    }

    /** A parked->onRoad car appeared at s = car.s. */
    spawn(car: Car): void {
        if (!this.carLayer) return;
        const parts = makeCarNode(this.carLayer, `RCar${car.id}`, CELL, car.len, car.color);
        setCarDir(parts, 'right');
        parts.node.setPosition(roadX(car.s) - DESIGN_W / 2, 10, 0);
        const pill = makeNode('Pill', parts.node, 0, -this.zoneH * 0.3, 0, 0);
        const inv = 1 / parts.node.scale.x;
        pill.setScale(inv, inv, 1); // undo car scale: pill lives in design px
        pill.setPosition(0, -this.zoneH * 0.3 * inv, 0);
        const pillG = pill.addComponent(Graphics);
        const pillLbl = makeLabel(pill, '', 20, new Color(0xff, 0xff, 0xff, 255));
        const rc: RC = {
            parts, pill, pillG, pillLbl,
            tint: parts.body.color.clone(), wob: Math.random() * 6.28,
            jammed: false, leaving: false,
            held: false, holdT: 0, id: car.id, cap: car.capacity,
            visLen: car.len * CELL * 0.9,
        };
        this.rcMap.set(car.id, rc);
        this.drawPill(rc);
    }

    private drawPill(rc: RC): void {
        const g = rc.pillG;
        const frac = Math.max(0, Math.min(1, this.landedFrac ? this.landedFrac(rc.id) : 0));
        g.clear();
        g.fillColor = new Color(0xff, 0xff, 0xff, 235);
        g.roundRect(-56, -17, 112, 34, 17);
        g.fill();
        g.fillColor = new Color(0x9a, 0x96, 0x8c, 255);
        g.roundRect(-52, -12, 104, 24, 12);
        g.fill();
        if (frac > 0.02) {
            g.fillColor = new Color(0x6f, 0xa8, 0x5a, 255);
            g.roundRect(-52, -12, Math.max(24, 104 * frac), 24, 12);
            g.fill();
        }
        rc.pillLbl.string = `${Math.round(rc.cap * frac)}/${rc.cap}`;
    }

    /**
     * Core reported carDone: keep the car cruising at road speed (visually)
     * until PictureView has no pending removals and no airborne grains for it
     * (max 1.5 s), then play the pop + speed-off.
     */
    holdDone(carId: number): void {
        const rc = this.rcMap.get(carId);
        if (!rc || rc.leaving) return;
        rc.held = true;
        rc.holdT = 0;
    }

    /** Visual car info for grain steering; null while absent or speeding off. */
    visualInfo(carId: number): { x: number; len: number } | null {
        const rc = this.rcMap.get(carId);
        if (!rc || rc.leaving) return null;
        return { x: rc.parts.node.position.x, len: rc.visLen };
    }

    /** Car finished collecting: pop, then accelerate off with speed streaks. */
    remove(carId: number): void {
        const rc = this.rcMap.get(carId);
        if (!rc || rc.leaving) return;
        rc.leaving = true;
        rc.held = false;
        rc.pill.active = false;
        const node = rc.parts.node;
        const base = node.scale.x;
        let t = 0, vel = 60, x = node.position.x;
        const streaks = makeNode('Streaks', this.fxLayer!, x, node.position.y, 10, 80);
        const sg = streaks.addComponent(Graphics);
        const carW = node.getComponent(UITransform)!.contentSize.width * base;
        this.fx.add((dt) => {
            t += dt;
            const pop = t < 0.18 ? 1 + 0.15 * Math.sin(Math.min(1, t / 0.18) * Math.PI) : 1;
            node.setScale(base * pop * (rc.jammed ? 0.94 : 1), base * pop * (rc.jammed ? 0.94 : 1), 1);
            vel += 2600 * dt;
            x += vel * dt;
            node.setPosition(x, node.position.y, 0);
            streaks.setPosition(x - carW * 0.55, node.position.y, 0);
            sg.clear();
            const a = Math.min(1, vel / 1400);
            for (let i = 0; i < 3; i++) {
                sg.lineWidth = 5 - i;
                sg.strokeColor = new Color(0xff, 0xff, 0xff, Math.round(120 * a * (1 - i * 0.3)));
                const yy = -16 + i * 16;
                sg.moveTo(-8, yy);
                sg.lineTo(-8 - 26 - vel * 0.022, yy);
                sg.stroke();
            }
            if (x > DESIGN_W / 2 + carW * 0.7) {
                streaks.destroy();
                node.destroy();
                this.rcMap.delete(carId);
                return true;
            }
            return false;
        });
    }

    setCounter(n: number, cap: number): void {
        this.counterN = n;
        this.counterCap = cap;
        this.drawCounter();
    }

    private drawCounter(): void {
        if (!this.counterBg || !this.counterLbl) return;
        const red = this.jammed || this.flashT > 0;
        const sf = spriteFrame(red ? 'pill_red' : 'pill_dark');
        if (sf) this.counterBg.spriteFrame = sf;
        this.counterLbl.string = `${this.counterN}/${this.counterCap}`;
    }

    /** Flash the counter red briefly (no-room tap / jam hit). */
    flash(): void {
        this.flashT = 0.5;
        this.drawCounter();
    }

    /** Road cars droop while jammed; restored after a continue. */
    setJammed(on: boolean): void {
        this.jammed = on;
        this.rcMap.forEach((rc) => {
            if (rc.leaving) return;
            if (on && !rc.jammed) {
                rc.jammed = true;
                rc.parts.node.setScale(rc.parts.node.scale.x * 0.94, rc.parts.node.scale.y * 0.94, 1);
                rc.parts.body.color = darken(rc.tint, 0.15);
            } else if (!on && rc.jammed) {
                rc.jammed = false;
                rc.parts.node.setScale(rc.parts.node.scale.x / 0.94, rc.parts.node.scale.y / 0.94, 1);
                rc.parts.body.color = rc.tint.clone();
            }
        });
        this.drawCounter();
    }

    update(dt: number, game: Game): void {
        if (this.flashT > 0) {
            this.flashT -= dt;
            if (this.flashT <= 0) { this.flashT = 0; this.drawCounter(); }
        }
        // asphalt strip + scrolling dashes (left->right at road speed)
        const pxPerS = DESIGN_W / game.cfg.visibleEnd;
        this.dashPhase = (this.dashPhase + (dt / game.cfg.lapTime) * pxPerS) % 86;
        const g = this.g;
        g.clear();
        const hw = DESIGN_W / 2;
        const rh = this.zoneH * 0.8;
        g.fillColor = ROAD_BG;
        g.roundRect(-hw, -rh / 2, DESIGN_W, rh, 14);
        g.fill();
        g.fillColor = ROAD_EDGE;
        g.roundRect(-hw, -rh / 2, DESIGN_W, 8, 4);
        g.fill();
        g.roundRect(-hw, rh / 2 - 8, DESIGN_W, 8, 4);
        g.fill();
        g.fillColor = DASH;
        const dashW = 46, period = 86;
        for (let x = -hw + this.dashPhase - period; x < hw; x += period) {
            const x0 = Math.max(x, -hw + 10), x1 = Math.min(x + dashW, hw - 10);
            if (x1 > x0) g.fillRect(x0, -4, x1 - x0, 8);
        }

        // sync on-road cars
        for (const car of game.cars) {
            if (car.state !== 'onRoad') continue;
            let rc = this.rcMap.get(car.id);
            if (!rc) {
                this.spawn(car);
                rc = this.rcMap.get(car.id)!;
            }
            if (!rc.leaving) {
                rc.wob += dt * Math.PI * 2 * 6;
                const wob = 1 + 0.015 * Math.sin(rc.wob);
                rc.parts.rot.setScale(wob, 2 - wob, 1);
                const x = roadX(car.s) - hw;
                // hidden while looping through the off-screen stretch
                rc.parts.node.active = car.s < game.cfg.visibleEnd + 0.01;
                rc.parts.node.setPosition(x, 10 + 2 * Math.sin(rc.wob * 0.5), 0);
                this.drawPill(rc);
            }
        }
        // Held cars (core done, grains still landing): keep cruising visually
        // at road speed, then pop off once the backlog has landed (1.5 s cap).
        const cruise = DESIGN_W / (game.cfg.visibleEnd * game.cfg.lapTime);
        this.rcMap.forEach((rc, id) => {
            if (!rc.held || rc.leaving) return;
            rc.holdT += dt;
            rc.wob += dt * Math.PI * 2 * 6;
            const wob = 1 + 0.015 * Math.sin(rc.wob);
            rc.parts.rot.setScale(wob, 2 - wob, 1);
            rc.parts.node.setPosition(rc.parts.node.position.x + cruise * dt, 10 + 2 * Math.sin(rc.wob * 0.5), 0);
            this.drawPill(rc);
            if ((this.pendingFor ? this.pendingFor(id) : 0) === 0 || rc.holdT >= 1.5) {
                this.remove(id);
            }
        });
        this.fx.forEach((f) => {
            if (f(dt)) this.fx.delete(f);
        });
        // The grain strip is raised above the cars; keep the counter above it.
        if (this.counter && this.counter.parent
            && this.counter.parent.children[this.counter.parent.children.length - 1] !== this.counter) {
            this.counter.setSiblingIndex(this.counter.parent.children.length - 1);
        }
    }
}
