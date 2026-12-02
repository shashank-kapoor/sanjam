export interface VisualPoint {
    x: number;
    y: number;
}

export interface VisualRect {
    left: number;
    right: number;
    bottom: number;
    top: number;
}

// Projected roof/arrow height from gen-cars' M[].z2, K, and RENDER_SCALE.
const MODEL_TOP_Z = [0, 146, 148, 182];
const PROJECTION_UP = 0.8;
const ARROW_TOP_Z_OFFSET = 0.5;
const ARROW_STROKE = 6;
const CAR_RENDER_SCALE = 0.625;
const SPRITE_CELL = 160; // CarView's scale denominator in pixels per cell.

export function projectedBodyHeight(cell: number, len: number): number {
    const model = Math.max(1, Math.min(3, len));
    const top = MODEL_TOP_Z[model] + ARROW_TOP_Z_OFFSET + ARROW_STROKE / 2;
    return top * PROJECTION_UP * CAR_RENDER_SCALE * (cell / SPRITE_CELL);
}

export function visualCarRect(
    centerX: number,
    centerY: number,
    halfWidth: number,
    halfHeight: number,
    bodyHeight: number,
): VisualRect {
    return {
        left: centerX - halfWidth,
        right: centerX + halfWidth,
        bottom: centerY - halfHeight,
        top: centerY + halfHeight + bodyHeight,
    };
}

export function firstVisualHit<T>(
    frontToBack: readonly T[],
    point: VisualPoint,
    rectFor: (item: T) => VisualRect | null,
): T | null {
    for (let i = 0; i < frontToBack.length; i++) {
        const item = frontToBack[i];
        const rect = rectFor(item);
        if (rect &&
            point.x >= rect.left && point.x <= rect.right &&
            point.y >= rect.bottom && point.y <= rect.top) {
            return item;
        }
    }
    return null;
}
