import { Color, EventTouch, Graphics, Node, Sprite, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { DIR_VEC } from '../core/types';
import type { Car, Game } from '../core/Game';
import { carLocalPos, makeCarNode, setCarDir, type CarParts } from './CarView';
import { firstVisualHit, projectedBodyHeight, visualCarRect } from './LotHitTest';
import { Mover, Spring } from './motion';
import { makeSprite } from './sprites';
import { colorOf, makeNode } from './ui';

export type TapHandler = (carId: number) => void;

/** Per-frame animation; returns true when finished. */
type Anim = (dt: number) => boolean;

const LOT_BG = new Color(0xbf, 0xc4, 0xd1, 255);
const LOT_KERB = new Color(0xaa, 0xb0, 0xc0, 255);
const LOT_LINE = new Color(0xb3, 0xb8, 0xc6, 150);

interface CarView { parts: CarParts }

export class LotView {
    readonly node: Node;
    onTap: TapHandler | null = null;
    private cell = 1;
    private gridW = 0;
    private gridH = 0;
    private game: Game | null = null;
    private readonly gridNode: Node;
    private readonly carLayer: Node;
    private readonly fxLayer: Node;
    private readonly carNodes = new Map<number, CarView>();
    /** Half the on-screen height of each car's ground footprint (draw-order key). */
    private readonly footHalf = new Map<number, number>();
    private readonly home = new Map<number, { pos: Vec3, scale: Vec3 }>();
    private readonly anims = new Map<number, Anim>();
    private readonly fx = new Set<Anim>();
    private readonly marks = new Map<number, Node>();
    private inputEnabled = true;
    private sortDirty = false;
    private lastAnimCount = 0;

    constructor(parent: Node, zoneW: number, zoneH: number) {
        this.node = makeNode('Lot', parent, 0, 0, zoneW, zoneH);
        this.gridNode = makeNode('Grid', this.node, 0, 0, zoneW, zoneH);
        this.gridNode.addComponent(Graphics);
        // Cars/Fx are siblings of Grid so no grid art can draw over them.
        this.carLayer = makeNode('Cars', this.node, 0, 0, zoneW, zoneH);
        this.fxLayer = makeNode('Fx', this.node, 0, 0, zoneW, zoneH);
        this.node.on(Node.EventType.TOUCH_START, this.handleTouch, this);
    }

    setInputEnabled(v: boolean): void {
        this.inputEnabled = v;
    }

    /** Resize the zone before the next build() (tall-grid extra space). */
    setZone(w: number, h: number): void {
        for (const n of [this.node, this.gridNode, this.carLayer, this.fxLayer]) {
            n.getComponent(UITransform)!.setContentSize(w, h);
        }
    }

    build(game: Game): void {
        this.game = game;
        this.carLayer.destroyAllChildren();
        this.fxLayer.destroyAllChildren();
        this.carNodes.clear();
        this.footHalf.clear();
        this.home.clear();
        this.anims.clear();
        this.fx.clear();
        this.marks.clear();
        const { w, h } = game.board;
        const zoneW = this.node.getComponent(UITransform)!.contentSize.width;
        const zoneH = this.node.getComponent(UITransform)!.contentSize.height;
        // cell = available/cells where available = zone - kerb ring (16) -
        // 12 px clearance each side. Cab roofs of top-row cars rise up to
        // ~0.25 cell above the grid, over the kerb ring.
        this.cell = Math.min((zoneW - 2 * 28) / w, (zoneH - 2 * 28) / h);
        this.gridW = w * this.cell;
        this.gridH = h * this.cell;
        this.gridNode.getComponent(UITransform)!.setContentSize(this.gridW, this.gridH);
        this.carLayer.getComponent(UITransform)!.setContentSize(this.gridW, this.gridH);
        this.fxLayer.getComponent(UITransform)!.setContentSize(this.gridW, this.gridH);

        const g = this.gridNode.getComponent(Graphics)!;
        g.clear();
        // lot panel: one clean rounded-rect kerb ring (radius 28)
        g.fillColor = LOT_KERB;
        g.roundRect(-this.gridW / 2 - 16, -this.gridH / 2 - 16, this.gridW + 32, this.gridH + 32, 28);
        g.fill();
        // tiled asphalt covers exactly the grid — its square corners sit 16 px
        // inside the panel edge, well clear of the kerb's r28 corner arcs
        const asp = makeSprite(this.gridNode, 'Asphalt', 'asphalt', this.gridW, this.gridH, Sprite.Type.TILED);
        asp.node.setPosition(0, 0, 0);
        asp.node.setSiblingIndex(0);
        // overlay node drawn above the asphalt: parking ticks + inner kerb seam
        const overlay = makeNode('Kerb', this.gridNode, 0, 0, this.gridW + 32, this.gridH + 32);
        const og = overlay.addComponent(Graphics);
        overlay.setSiblingIndex(1);
        og.fillColor = LOT_LINE;
        for (let x = 1; x < w; x++) {
            og.fillRect(x * this.cell - this.gridW / 2 - 1.5, -this.gridH / 2, 3, this.gridH);
        }
        for (let y = 1; y < h; y++) {
            og.fillRect(-this.gridW / 2, y * this.cell - this.gridH / 2 - 1.5, this.gridW, 3);
        }

        // planters on blocked cells
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (game.board.isWall(x, y)) {
                    const px = (x + 0.5) * this.cell - this.gridW / 2;
                    const py = (y + 0.5) * this.cell - this.gridH / 2;
                    const p = makeSprite(this.gridNode, `Planter${x}_${y}`, 'planter', this.cell * 0.92, this.cell * 0.92);
                    p.node.setPosition(px, py, 0);
                }
            }
        }
        // cars
        for (const car of game.cars) this.spawnCar(car);
    }

    private spawnCar(car: Car): void {
        const parts = makeCarNode(this.carLayer, `Car${car.id}`, this.cell, car.len, car.color);
        const p = carLocalPos(car, this.cell, this.gridW, this.gridH);
        parts.node.setPosition(p.x, p.y, 0);
        setCarDir(parts, car.dir);
        this.footHalf.set(car.id, ((car.len - 1) * Math.abs(DIR_VEC[car.dir].dy) + 1) * this.cell / 2);
        this.sortDirty = true;
        this.carNodes.set(car.id, { parts });
        this.home.set(car.id, { pos: parts.node.position.clone(), scale: parts.node.scale.clone() });
    }

    /** Stop any running animation and snap the car back to its parked transform. */
    private resetCar(carId: number): CarView | null {
        const cv = this.carNodes.get(carId);
        const h = this.home.get(carId);
        if (!cv || !h) return null;
        this.anims.delete(carId);
        Tween.stopAllByTarget(cv.parts.node);
        cv.parts.node.setPosition(h.pos);
        cv.parts.node.setScale(h.scale);
        cv.parts.rot.setScale(1, 1, 1);
        return cv;
    }

    /** Restore all parked cars to drawn positions (used on reload). */
    refresh(): void {
        if (!this.game) return;
        for (const car of this.game.cars) {
            if (car.state === 'parked' && !this.carNodes.has(car.id)) this.spawnCar(car);
        }
    }

    private handleTouch(e: EventTouch): void {
        const game = this.game;
        const onTap = this.onTap;
        if (!this.inputEnabled || !game || !onTap) return;
        const ut = this.gridNode.getComponent(UITransform)!;
        const wp = e.getUILocation();
        const local = ut.convertToNodeSpaceAR(new Vec3(wp.x, wp.y, 0));
        const frontToBack = this.carLayer.children.slice().reverse();
        const hit = firstVisualHit(frontToBack, { x: local.x, y: local.y }, (node) => {
            const carId = Number(node.name.slice(3));
            const car = game.cars[carId];
            if (!car || car.state !== 'parked') return null;
            const dir = DIR_VEC[car.dir];
            const halfWidth = ((car.len - 1) * Math.abs(dir.dx) + 1) * this.cell / 2;
            const halfHeight = this.footHalf.get(carId) ?? this.cell / 2;
            const position = node.position;
            return visualCarRect(
                position.x,
                position.y,
                halfWidth,
                halfHeight,
                projectedBodyHeight(this.cell, car.len),
            );
        });
        if (hit) {
            onTap(Number(hit.name.slice(3)));
            return;
        }
        const gx = Math.floor((local.x + this.gridW / 2) / this.cell);
        const gy = Math.floor((local.y + this.gridH / 2) / this.cell);
        if (gx < 0 || gy < 0 || gx >= game.board.w || gy >= game.board.h) return;
        const carId = game.board.occupant(gx, gy);
        if (carId >= 0) onTap(carId);
    }

    /** Bump: accelerate to the blocker, squash on contact, spring home. */
    bump(car: Car, cells: number, blockerId: number | null): void {
        const cv = this.resetCar(car.id);
        const h = this.home.get(car.id);
        if (!cv || !h) return;
        const v = DIR_VEC[car.dir];
        const node = cv.parts.node;
        const rot = cv.parts.rot;
        const dist = Math.max(0.18, cells) * this.cell;
        const travel = new Mover(this.cell * 90, this.cell * 22);
        const back = new Spring(0, 30, 0.5);
        let off = 0;
        let phase: 'drive' | 'spring' = 'drive';
        let hitDone = false;
        const self = this;
        this.anims.set(car.id, (dt) => {
            if (phase === 'drive') {
                off += travel.step(dt);
                if (off >= dist) {
                    off = dist;
                    phase = 'spring';
                    back.v = dist;
                    back.vel = travel.vel * 0.25;
                    rot.setScale(0.9, 1.06, 1);
                    if (!hitDone) {
                        hitDone = true;
                        if (blockerId !== null) self.nudge(blockerId, car.dir);
                        self.dust(
                            h.pos.x + v.dx * (dist + self.cell * 0.45),
                            h.pos.y + v.dy * (dist + self.cell * 0.45),
                        );
                    }
                }
            } else {
                off = back.step(dt);
                const s = 0.9 + (1 - Math.abs(off / Math.max(1, dist))) * 0.1;
                rot.setScale(s, 2 - s, 1);
                if (back.settled) {
                    node.setPosition(h.pos);
                    rot.setScale(1, 1, 1);
                    return true;
                }
            }
            node.setPosition(h.pos.x + v.dx * off, h.pos.y + v.dy * off, 0);
            return false;
        });
    }

    /** Small knock-back-and-recover on the blocker car. */
    private nudge(carId: number, dir: Car['dir']): void {
        const cv = this.carNodes.get(carId);
        const h = this.home.get(carId);
        if (!cv || !h || this.anims.has(carId)) return;
        const v = DIR_VEC[dir];
        const sp = new Spring(0, 26, 0.45);
        sp.v = this.cell * 0.06;
        sp.vel = 0;
        const node = cv.parts.node;
        this.anims.set(carId, (dt) => {
            const off = sp.step(dt);
            node.setPosition(h.pos.x + v.dx * off, h.pos.y + v.dy * off, 0);
            if (sp.settled) { node.setPosition(h.pos); return true; }
            return false;
        });
    }

    /** Dust puff at a lot-local position: 8-10 tan circles expanding/fading. */
    private dust(x: number, y: number): void {
        const n = makeNode('Dust', this.fxLayer, x, y, 8, 8);
        const g = n.addComponent(Graphics);
        const seeds = Array.from({ length: 9 }, (_, i) => ({
            a: (i / 9) * Math.PI * 2 + (i * 0.7),
            sp: this.cell * (0.5 + (i % 3) * 0.3),
            r: this.cell * (0.05 + (i % 4) * 0.02),
        }));
        let t = 0;
        this.fx.add((dt) => {
            t += dt;
            const k = t / 0.42;
            if (k >= 1) { n.destroy(); return true; }
            g.clear();
            for (const s of seeds) {
                const d = s.sp * k;
                g.fillColor = new Color(0xd8, 0xcf, 0xbc, Math.round(170 * (1 - k)));
                g.circle(Math.cos(s.a) * d, Math.sin(s.a) * d, s.r * (0.6 + k));
                g.fill();
            }
            return false;
        });
    }

    /** No-room: lateral decaying shake (~0.25 s). */
    noRoom(car: Car): void {
        const cv = this.resetCar(car.id);
        const h = this.home.get(car.id);
        if (!cv || !h) return;
        const v = DIR_VEC[car.dir];
        const node = cv.parts.node;
        const amp = this.cell * 0.09;
        let t = 0;
        this.anims.set(car.id, (dt) => {
            t += dt;
            if (t >= 0.25) {
                node.setPosition(h.pos);
                return true;
            }
            const s = amp * Math.sin(t * Math.PI * 2 * 11) * Math.exp(-t * 9);
            node.setPosition(h.pos.x - v.dy * s, h.pos.y + v.dx * s, 0);
            return false;
        });
    }

    /** Exit: squash, constant acceleration past the lot edge, late fade, destroy. */
    exit(car: Car): void {
        const cv = this.resetCar(car.id);
        const h = this.home.get(car.id);
        if (!cv || !h) return;
        this.carNodes.delete(car.id);
        this.home.delete(car.id);
        this.sortDirty = true;
        const v = DIR_VEC[car.dir];
        const node = cv.parts.node;
        const rot = cv.parts.rot;
        const op = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        const squash = new Spring(1, 26, 0.6);
        squash.v = 0.94;
        const mover = new Mover(45, 14); // cells/s^2, cap cells/s
        // distance from home along dir until the car is fully past the lot edge
        let edgeDist = Infinity;
        if (v.dx !== 0) edgeDist = Math.min(edgeDist, (v.dx > 0 ? this.gridW / 2 - h.pos.x : h.pos.x + this.gridW / 2));
        if (v.dy !== 0) edgeDist = Math.min(edgeDist, (v.dy > 0 ? this.gridH / 2 - h.pos.y : h.pos.y + this.gridH / 2));
        edgeDist += car.len * this.cell;
        let off = 0;
        let fade = 1;
        let fading = false;
        this.fx.add((dt) => {
            const s = squash.step(dt);
            rot.setScale(s, 2 - s, 1);
            off += mover.step(dt) * this.cell;
            if (off >= edgeDist && !fading) fading = true;
            if (fading) {
                fade -= dt / 0.15;
                op.opacity = Math.max(0, Math.round(255 * fade));
                if (fade <= 0) { node.destroy(); return true; }
            }
            node.setPosition(h.pos.x + v.dx * off, h.pos.y + v.dy * off, 0);
            return false;
        });
    }

    /** Re-read the live colour of parked cars after a booster mutation. */
    retint(carIds: number[]): void {
        if (!this.game) return;
        for (const id of carIds) {
            const cv = this.carNodes.get(id);
            const car = this.game.cars[id];
            if (cv && car) cv.parts.body.color = colorOf(car.color);
        }
    }

    /** Staggered 1 -> 1.15 -> 1 pop on the given cars (40 ms apart, 0.6 s cap). */
    popCars(carIds: number[]): void {
        carIds.forEach((id, i) => {
            const cv = this.carNodes.get(id);
            const h = this.home.get(id);
            if (!cv || !h) return;
            const delay = Math.min(i * 0.04, 0.6);
            let t = -delay;
            this.anims.set(id, (dt) => {
                t += dt;
                if (t < 0) return false;
                const k = Math.min(1, t / 0.22);
                const s = k < 0.5 ? 1 + 0.3 * k : 1.15 - 0.3 * (k - 0.5);
                cv.parts.node.setScale(h.scale.x * s, h.scale.y * s, 1);
                if (k >= 1) { cv.parts.node.setScale(h.scale); return true; }
                return false;
            });
        });
    }

    /** Persistent selection marker for target mode (e.g. first swap pick). */
    mark(carId: number): void {
        const h = this.home.get(carId);
        if (!h || this.marks.has(carId)) return;
        const ring = makeNode('Mark', this.fxLayer, h.pos.x, h.pos.y, 8, 8);
        const g = ring.addComponent(Graphics);
        g.lineWidth = 8;
        g.strokeColor = new Color(0xff, 0xff, 0xff, 235);
        const cv = this.carNodes.get(carId);
        const r = cv ? Math.max(cv.parts.node.getComponent(UITransform)!.contentSize.width, cv.parts.node.getComponent(UITransform)!.contentSize.height) * 0.52 : this.cell;
        g.circle(0, 0, Math.max(r, this.cell * 0.7));
        g.stroke();
        this.marks.set(carId, ring);
        if (cv) cv.parts.node.setScale(h.scale.x * 1.06, h.scale.y * 1.06, 1);
    }

    unmarkAll(): void {
        this.marks.forEach((ring, id) => {
            ring.destroy();
            const cv = this.carNodes.get(id);
            const h = this.home.get(id);
            if (cv && h) cv.parts.node.setScale(h.scale);
        });
        this.marks.clear();
    }

    /**
     * Lift booster: the car scales to 1.25 with a growing shadow offset,
     * rises and fades toward the road over ~0.35 s, then disappears (the
     * 'joined' event spawns it on the road a tick later).
     */
    lift(car: Car): void {
        const cv = this.resetCar(car.id);
        const h = this.home.get(car.id);
        if (!cv || !h) return;
        this.carNodes.delete(car.id);
        this.home.delete(car.id);
        this.sortDirty = true;
        const node = cv.parts.node;
        const op = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        let t = 0;
        this.fx.add((dt) => {
            t += dt;
            const k = Math.min(1, t / 0.35);
            const s = 1 + 0.25 * k;
            node.setScale(h.scale.x * s, h.scale.y * s, 1);
            cv.parts.shadow.setPosition(9 + 26 * k, -15 - 30 * k);
            node.setPosition(h.pos.x, h.pos.y + 130 * k * k, 0);
            op.opacity = Math.round(255 * (1 - k * k));
            if (k >= 1) { node.destroy(); return true; }
            return false;
        });
    }

    /** Remove the lot node of a car that joined the road (in case anim was skipped). */
    hide(carId: number): void {
        const cv = this.carNodes.get(carId);
        if (cv) {
            Tween.stopAllByTarget(cv.parts.node);
            cv.parts.node.destroy();
        }
        this.carNodes.delete(carId);
        this.home.delete(carId);
        this.anims.delete(carId);
    }

    /** Hint: springy scale pulse x2 with a soft white ring. */
    pulse(carId: number): void {
        const cv = this.resetCar(carId);
        const h = this.home.get(carId);
        if (!cv || !h) return;
        const node = cv.parts.node;
        const ring = makeNode('Ring', this.fxLayer, h.pos.x, h.pos.y, 8, 8);
        const rg = ring.addComponent(Graphics);
        const r0 = this.cell * 0.6;
        let t = 0;
        this.fx.add((dt) => {
            t += dt;
            if (t >= 0.7) { ring.destroy(); return true; }
            const k = (t % 0.35) / 0.35;
            rg.clear();
            rg.lineWidth = 6 * (1 - k) + 1;
            rg.strokeColor = new Color(0xff, 0xff, 0xff, Math.round(200 * (1 - k)));
            rg.circle(0, 0, r0 * (1 + k * 0.7));
            rg.stroke();
            return false;
        });
        const sp = new Spring(1, 20, 0.5);
        let tt = 0;
        this.anims.set(carId, (dt) => {
            tt += dt;
            if (tt >= 0.8) { node.setScale(h.scale); return true; }
            if ((tt < 0.02 || Math.abs(tt - 0.38) < dt) && sp.vel === 0) sp.vel = 3.2;
            const s = Math.max(0.7, sp.step(dt));
            node.setScale(h.scale.x * s, h.scale.y * s, 1);
            return false;
        });
    }

    /**
     * Cars whose footprint sits lower on screen draw later: in the 3/4 view a
     * car's body rises up-screen over the car parked behind it. Cars that
     * are bumping/exiting or otherwise animating draw above parked cars.
     */
    private resort(): void {
        const kids = this.carLayer.children.slice();
        const moving = new Set<number>();
        this.anims.forEach((_, id) => moving.add(id));
        kids.forEach((k) => {
            const id = parseInt(k.name.slice(3), 10);
            if (!this.carNodes.has(id)) moving.add(id); // exit/lift: still drawn, no longer parked
        });
        const bottom = (n: Node) => n.position.y
            - (this.footHalf.get(parseInt(n.name.slice(3), 10)) ?? n.getComponent(UITransform)!.contentSize.height / 2);
        kids.sort((a, b) => {
            const ma = moving.has(parseInt(a.name.slice(3), 10));
            const mb = moving.has(parseInt(b.name.slice(3), 10));
            if (ma !== mb) return ma ? 1 : -1;
            return bottom(a) - bottom(b);
        });
        kids.forEach((k, i) => k.setSiblingIndex(i));
    }

    update(dt: number): void {
        this.anims.forEach((a, id) => {
            if (a(dt)) this.anims.delete(id);
        });
        this.fx.forEach((f) => {
            if (f(dt)) this.fx.delete(f);
        });
        if (this.sortDirty || this.lastAnimCount !== this.anims.size) {
            this.resort();
            this.lastAnimCount = this.anims.size;
            this.sortDirty = false;
        }
    }
}
