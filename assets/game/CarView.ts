import { Node, Sprite } from 'cc';
import { DIR_VEC, isDiagonal } from '../core/types';
import type { Dir } from '../core/types';
import type { Car } from '../core/Game';
import { makeSprite, spriteFrame } from './sprites';
import { colorOf, makeNode } from './ui';

/** Angle (degrees, CCW) so the car's local +x axis points along dir. */
export function dirAngle(dir: Dir): number {
    const v = DIR_VEC[dir];
    return Math.atan2(v.dy, v.dx) * 180 / Math.PI;
}

const SPRITE_CELL = 256; // generator px per grid cell
const SPRITE_H = 320;

export interface CarParts {
    node: Node;
    rot: Node;
    body: Sprite;
    shadow: Node;
}

// Screen-space shadow offset (bottom-right) in sprite px — ≈+6,-10 design px at cell 170.
const SHADOW_OFF_X = 9;
const SHADOW_OFF_Y = -15;

/**
 * Sprite-layered toy car pointing +x before rotation:
 * outer node (unrotated) holds a `rot` child (set via setCarAngle) containing
 * shadow + under/body(tinted)/detail sprites. The shadow rotates with the body
 * but keeps a fixed screen-space offset toward the bottom-right.
 * `cell` = design px per grid cell; the whole car scales with it.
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
    const natW = len * SPRITE_CELL + 64;
    const node = makeNode(name, parent, 0, 0, natW * scale, SPRITE_H * scale);
    node.setScale(scale, scale, 1);

    const rot = makeNode('Rot', node, 0, 0, natW, SPRITE_H);
    const shadow = makeSprite(rot, 'Shadow', `car_${model}_shadow`, natW, SPRITE_H);
    makeSprite(rot, 'Under', `car_${model}_under`, natW, SPRITE_H);
    const body = makeSprite(rot, 'Body', `car_${model}_body`, natW, SPRITE_H);
    body.sprite.color = colorOf(colorName);
    makeSprite(rot, 'Detail', `car_${model}_detail`, natW, SPRITE_H);

    const parts = { node, rot, body: body.sprite, shadow: shadow.node };
    setCarAngle(parts, 0);
    return parts;
}

/** Set the car's heading (degrees CCW) and place the shadow so its screen offset stays bottom-right. */
export function setCarAngle(parts: CarParts, angleDeg: number): void {
    parts.rot.angle = angleDeg;
    const r = angleDeg * Math.PI / 180;
    const c = Math.cos(r), s = Math.sin(r);
    parts.shadow.setPosition(
        SHADOW_OFF_X * c + SHADOW_OFF_Y * s,
        -SHADOW_OFF_X * s + SHADOW_OFF_Y * c,
        0,
    );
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
