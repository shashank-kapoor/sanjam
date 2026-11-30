// The 100-level difficulty curve — exact spec.
// n -> { target, params } for the level generator.

const OFFSETS = { 1: -0.6, 2: -0.3, 3: 0, 4: 0.1, 5: 0.3, 6: 0.4, 7: 0.5, 8: 0.7, 9: 1.0, 0: -1.0 };
const OFFSETS_101 = { 1: -0.4, 2: -0.2, 3: 0, 4: 0, 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.4, 9: 0.6, 0: -0.6 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function curveTarget(n) {
    if (n >= 101) {
        // Levels 101-120: the "much harder" band — bigger lots, finer art.
        const v = (n - 101) / 19;
        const target = clamp(7.6 + 1.6 * v + OFFSETS_101[n % 10], 7.2, 9.5);
        const h = n <= 110 ? 13 : 14;
        return {
            target,
            u: v,
            params: {
                w: 12, h,
                carCount: Math.round(62 + 28 * v),
                colours: n <= 108 ? 7 : 8,
                roadCapacity: (n === 109 || n === 119) ? 4 : 5, // 4 first, fall back to 5 in genLevel
                len2Share: 0.28,
                len3Share: 0.12,
                diagShare: 0.15,
                blockedMin: 4, blockedMax: 8,
                picW: 240, picHMin: 170, picHMax: 200,
                minRegions: n <= 110 ? 60 : 90,
                minCars: n <= 110 ? 60 : 70,
                fillCap: 0.8,
            },
        };
    }
    const base = 2.5 + 5.0 * (n - 11) / 89;
    const offset = OFFSETS[n % 10];
    const target = clamp(base + offset, 1.5, 9);
    const u = clamp((target - 1.5) / 7.5, 0, 1);

    const w = Math.min(11, Math.round(7 + 4 * u));
    const h = Math.min(13, Math.round(7 + 6 * u));
    let carCount = Math.round(12 + 48 * u);
    const maxCars = Math.floor(w * h * 0.75);
    carCount = Math.min(carCount, maxCars);
    const colours = clamp(Math.round(3 + 4.5 * u), 3, 8);
    const spike = n % 10 === 9 && n >= 29;
    const roadCapacity = spike ? 4 : 5;

    return {
        target,
        u,
        params: {
            w, h, carCount, colours, roadCapacity,
            len2Share: 0.30,
            len3Share: 0.08 + 0.17 * u,
            diagShare: 0.10 + 0.10 * u,
            blocked: Math.round(6 * u),
        },
    };
}
