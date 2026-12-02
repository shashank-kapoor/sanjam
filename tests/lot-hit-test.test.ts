import { describe, expect, it } from 'vitest';
import { firstVisualHit, projectedBodyHeight, visualCarRect } from '../assets/game/LotHitTest';

describe('lot visual hit testing', () => {
    it('selects the first matching car in front-to-back draw order', () => {
        const back = { id: 1, rect: visualCarRect(0, 0, 20, 20, 20) };
        const front = { id: 2, rect: visualCarRect(0, 0, 20, 20, 20) };
        const hit = firstVisualHit(
            [front, back],
            { x: 0, y: 30 },
            car => car.rect,
        );
        expect(hit).toBe(front);
    });

    it('extends the footprint by the model-specific projected arrow height', () => {
        expect(projectedBodyHeight(160, 1)).toBeCloseTo(74.75);
        expect(projectedBodyHeight(160, 2)).toBeCloseTo(75.75);
        expect(projectedBodyHeight(160, 3)).toBeCloseTo(92.75);
        const rect = visualCarRect(0, 0, 40, 40, projectedBodyHeight(160, 1));
        expect(firstVisualHit([rect], { x: 0, y: 115 }, () => rect)).toBeNull();
        expect(firstVisualHit([rect], { x: 0, y: 110 }, () => rect)).toBe(rect);
    });
});
