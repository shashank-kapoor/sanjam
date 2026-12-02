import { Node, Sprite } from 'cc';
import { DIR_VEC, isDiagonal } from '../core/types';
import type { Dir } from '../core/types';
import type { Car } from '../core/Game';
import { makeSprite, spriteFrame } from './sprites';
import { colorOf, makeNode } from './ui';

/** Angle (degrees, CCW) so the car's forward axis points along dir. */
export function dirAngle(dir: Dir): number {
    const v = DIR_VEC[dir];
    return Math.atan2(v.dy, v.dx) * 180 / Math.PI;
}

const SPRITE_CELL = 160; // sprite px per grid cell (tools/gen-cars.mjs CAR_CELL * RENDER_SCALE)
/** Sprite canvas px (square) per model — tools/gen-cars.mjs CANVAS * RENDER_SCALE. */
const SPRITE_CANVAS = [0, 360, 500, 660];

const DIR_HEADING: Record<Dir, string> = {
    right: 'r', up: 'u', down: 'd', left: 'l',
    'up-right': 'ur', 'down-right': 'dr', 'up-left': 'ul', 'down-left': 'dl',
};
const LAYERS = ['shadow', 'under', 'body', 'detail'] as const;

export interface CarParts {
    node: Node;
    /** Rotated to the heading: bump/exit squash stays axis-aligned with travel. */
    rot: Node;
    /** Counter-rotation node holding the pre-rendered heading sprites. */
    unrot: Node;
    body: Sprite;
    shadow: Node;
    model: number;
    dir: Dir;
    layers: Sprite[];
}

/**
 * Sprite-layered toy car: each heading is a separate pre-rendered sprite set
 * (3/4 oblique view: height rises up-screen), so sprites are never rotated.
 * `rot` still carries dirAngle so directional squash/nudge animations keep
 * working; `unrot` cancels it for display. `cell` = design px per grid cell.
 */
export function makeCarNode(
    parent: Node,
    name: string,
    cell: number,
    len: number,
    colorName: string,
): CarParts {
    const model = Math.max(1, Math.min(3, len));
    const scale = cell / SPRITE_CELL;
    const C = SPRITE_CANVAS[model];
    const node = makeNode(name, parent, 0, 0, C * scale, C * scale);
    node.setScale(scale, scale, 1);

    const rot = makeNode('Rot', node, 0, 0, C, C);
    const unrot = makeNode('Unrot', rot, 0, 0, C, C);
    const layers = LAYERS.map((l, i) => {
        const s = makeSprite(unrot, l[0].toUpperCase() + l.slice(1), `car_${model}_r_${l}`, C, C);
        return s.sprite;
    });
    layers[2].color = colorOf(colorName);

    const parts: CarParts = {
        node, rot, unrot,
        body: layers[2], shadow: layers[0].node,
        model, dir: 'right', layers,
    };
    setCarDir(parts, 'right');
    return parts;
}

/** Select the pre-rendered sprite set for a heading (squash axis = dirAngle). */
export function setCarDir(parts: CarParts, dir: Dir): void {
    parts.dir = dir;
    const a = dirAngle(dir);
    parts.rot.angle = a;
    parts.unrot.angle = -a;
    const h = DIR_HEADING[dir];
    parts.layers.forEach((sp, i) => {
        const sf = spriteFrame(`car_${parts.model}_${h}_${LAYERS[i]}`);
        if (sf) sp.spriteFrame = sf;
    });
}

/** Visual tilt (deg, kept small) layered on top of the heading sprite. */
export function setCarTilt(parts: CarParts, deg: number): void {
    parts.unrot.angle = -dirAngle(parts.dir) + deg;
}

/** Place a parked car's node on the lot grid (local coords). */
export function carLocalPos(car: Car, cell: number, gridW: number, gridH: number): { x: number; y: number } {
    const v = DIR_VEC[car.dir];
    const cx = car.x + v.dx * (car.len - 1) / 2;
    const cy = car.y + v.dy * (car.len - 1) / 2;
    return {
        x: (cx + 0.5) * cell - gridW / 2,
        y: (cy + 0.5) * cell - gridH / 2,
    };
}

export function carIsDiagonal(car: Car): boolean {
    return isDiagonal(car.dir);
}

export { spriteFrame };
