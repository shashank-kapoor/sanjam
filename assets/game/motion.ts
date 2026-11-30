/**
 * Tiny kinematic helpers for view-side animation (per-frame, not tweens).
 * Values are scalars; callers project onto drive vectors.
 */

/** Critically/under-damped spring toward a target value. */
export class Spring {
    v = 0;
    vel = 0;
    /** omega = stiffness (rad/s), zeta = damping ratio (<1 = under-damped). */
    constructor(
        public target = 0,
        public omega = 22,
        public zeta = 0.55,
    ) {}

    step(dt: number): number {
        const k = this.omega * this.omega;
        const c = 2 * this.zeta * this.omega;
        this.vel += (-k * (this.v - this.target) - c * this.vel) * dt;
        this.v += this.vel * dt;
        return this.v;
    }

    get settled(): boolean {
        return Math.abs(this.v - this.target) < 0.001 && Math.abs(this.vel) < 0.01;
    }
}

/** Constant-acceleration mover with a velocity cap. */
export class Mover {
    vel = 0;
    constructor(
        public accel: number,
        public vmax: number,
    ) {}

    /** Advance one step; returns distance travelled this step. */
    step(dt: number): number {
        const prev = this.vel;
        this.vel = Math.min(this.vmax, this.vel + this.accel * dt);
        return (prev + this.vel) * 0.5 * dt;
    }
}
