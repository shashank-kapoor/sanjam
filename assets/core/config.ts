import type { ColorName } from './types';

export const COLOR_HEX: Record<ColorName, string> = {
    red: '#D3222A',
    orange: '#FF7A00',
    yellow: '#FFD21F',
    green: '#2E9E3F',
    blue: '#2D8BE8',
    purple: '#7B2FB5',
    pink: '#F79AC0',
    white: '#F4ECDD',
};

export const COLOR_NAMES: ColorName[] = [
    'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white',
];

export interface GameConfig {
    /** Fixed sim tick, seconds. */
    tick: number;
    /** Seconds from tap until an exiting car reaches the road. */
    exitToRoadTime: number;
    /** Road param: a car may merge at s=0 only when no on-road car has s < minGap. */
    minGap: number;
    /** Seconds per full road lap. */
    lapTime: number;
    /** Visible stretch of the road: s in [0, visibleEnd). */
    visibleEnd: number;
    /** Picture column centers map to s in [roadStart, roadEnd]. */
    roadStart: number;
    roadEnd: number;
    maxContinues: number;
    defaultRoadCapacity: number;
    /** Max dt (seconds) fed into advance() by the view. */
    maxAdvanceDt: number;
    /** Void-rise: a same-colour neighbour column must stand this much taller
     *  for the void to slide into it (1 = slide into any strictly taller one). */
    riseMinDrop: number;
    /** Max grains a car may take from one column per crossing (level JSON may override). */
    takePerColumn: number;
}

export const DEFAULT_CONFIG: GameConfig = {
    tick: 1 / 60,
    exitToRoadTime: 0.6,
    minGap: 0.09,
    lapTime: 4,
    visibleEnd: 0.625,
    roadStart: 0.1,
    roadEnd: 0.525,
    maxContinues: 2,
    defaultRoadCapacity: 5,
    maxAdvanceDt: 0.1,
    riseMinDrop: 1,
    takePerColumn: 30,
};

/** Road param s at which the center of picture column c (of W) sits. */
export function columnCenterS(c: number, w: number, cfg: GameConfig = DEFAULT_CONFIG): number {
    return cfg.roadStart + ((c + 0.5) / w) * (cfg.roadEnd - cfg.roadStart);
}

/** X position (0..1080 design space) of a road param s on the visible stretch. */
export function roadX(s: number, cfg: GameConfig = DEFAULT_CONFIG): number {
    return (s / cfg.visibleEnd) * 1080;
}
