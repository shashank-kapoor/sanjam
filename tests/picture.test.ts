import { describe, expect, it } from 'vitest';
import { Picture } from '../assets/core/Picture';
import { decodeRle, encodeRle, specRows } from '../assets/core/SandGrid';

const spec = {
    palette: { R: 'red', B: 'blue', Y: 'yellow' },
    rows: [
        'BY', // top row
        'RB',
        'RR', // bottom row
    ],
};

describe('Picture (granular)', () => {
    it('exposes the bottom grain of each column', () => {
        const p = Picture.fromSpec(spec);
        expect(p.exposedColor(0)).toBe('red');
        expect(p.exposedColor(1)).toBe('red');
        expect(p.grainsLeft).toBe(6);
    });

    it('single column behaves as a stack: grains drop in place', () => {
        const one = Picture.fromSpec({
            palette: { R: 'red', B: 'blue', Y: 'yellow' },
            rows: ['B', 'Y', 'R'],
        });
        expect(one.take(0)).toBe('red');
        expect(one.exposedColor(0)).toBe('yellow');
        expect(one.take(0)).toBe('yellow');
        expect(one.exposedColor(0)).toBe('blue');
        expect(one.take(0)).toBe('blue');
        expect(one.exposedColor(0)).toBeNull();
    });

    it('sand slides diagonally when nothing sits straight above the void', () => {
        // heights [1,2]: removing col 0's only grain pulls (1,1)=blue down-left.
        const p = Picture.fromSpec({
            palette: { R: 'red', B: 'blue', Y: 'yellow' },
            rows: ['..', '.B', 'RY'],
        });
        expect(p.take(0)).toBe('red');
        expect(p.exposedColor(0)).toBe('blue');
        expect(p.exposedColor(1)).toBe('yellow');
        expect(p.grid.height[0]).toBe(1);
        expect(p.grid.height[1]).toBe(1);
    });

    it('a deep enough void triggers a surface slump into it', () => {
        // heights [4,1]: removing col 1's grain avalanches (0,1) down-right,
        // then the void climbs col 0 leaving a 3-vs-1 cliff -> slump.
        const p = Picture.fromSpec({
            palette: { R: 'red', B: 'blue', Y: 'yellow' },
            rows: ['B.', 'Y.', 'R.', 'RY'],
        });
        // bottom->top: col0 [R,R,Y,B], col1 [Y]
        expect(p.take(1)).toBe('yellow');
        expect(p.grid.height[0]).toBe(2);
        expect(p.grid.height[1]).toBe(2);
        // col1 = [R (avalanched), B (slumped off col0's top)]
        expect(p.exposedColor(1)).toBe('red');
        const blueIdx = p.colorNames.indexOf('blue');
        expect(p.grid.cells[1 + p.grid.w]).toBe(blueIdx);
    });

    it('activeColors reflects the bottom row', () => {
        const p = Picture.fromSpec({
            palette: { R: 'red', B: 'blue', Y: 'yellow' },
            rows: ['B', 'Y', 'R'],
        });
        expect([...p.activeColors()]).toEqual(['red']);
        p.take(0);
        expect([...p.activeColors()]).toEqual(['yellow']);
        p.take(0);
        expect([...p.activeColors()]).toEqual(['blue']);
        p.take(0);
        expect([...p.activeColors()]).toEqual([]);
    });

    it('grainsLeftOfColor tracks removals', () => {
        const p = Picture.fromSpec(spec);
        expect(p.grainsLeftOfColor('red')).toBe(3);
        expect(p.grainsLeftOfColor('blue')).toBe(2);
        expect(p.grainsLeftOfColor('yellow')).toBe(1);
        p.take(0);
        expect(p.grainsLeftOfColor('red')).toBe(2);
        expect(p.grainsLeft).toBe(5);
    });

    it('clone shares nothing mutable: removals do not leak between clones', () => {
        const p = Picture.fromSpec(spec);
        const c = p.clone();
        c.take(0);
        expect(p.grainsLeft).toBe(6);
        expect(c.grainsLeft).toBe(5);
        expect(p.exposedColor(0)).toBe('red');
        expect(p.grid.hash()).not.toBe(c.grid.hash());
    });

    it('empty column exposes null', () => {
        const p = Picture.fromSpec({ palette: { R: 'red' }, rows: ['R.', '.R'] });
        expect(p.exposedColor(0)).toBe('red');
        expect(p.exposedColor(1)).toBe('red');
        p.take(1);
        p.take(1);
        expect(p.exposedColor(1)).toBeNull();
    });

    it('rle: encode->decode round-trips rows and builds the same grid', () => {
        const rows = ['RRRBBY', 'RBBBBY', 'RRRRYY', '...RRY'];
        const rle = encodeRle(rows);
        expect(rle).toEqual(['3R2B1Y', '1R4B1Y', '4R2Y', '3.2R1Y']);
        expect(decodeRle(rle)).toEqual(rows);
        const a = Picture.fromSpec({ palette: spec.palette, rows });
        const b = Picture.fromSpec({ palette: spec.palette, rle });
        expect(b.grid.cells).toEqual(a.grid.cells);
        expect(b.grid.height).toEqual(a.grid.height);
        expect(specRows({ palette: spec.palette, rle })).toEqual(rows);
    });
});
