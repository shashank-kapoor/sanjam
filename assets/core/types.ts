export type Dir =
    | 'up' | 'down' | 'left' | 'right'
    | 'up-left' | 'up-right' | 'down-left' | 'down-right';

export type ColorName =
    | 'red' | 'orange' | 'yellow' | 'green'
    | 'blue' | 'purple' | 'pink' | 'white';

export type CarState = 'parked' | 'exiting' | 'onRoad' | 'done';

export type GameStatus = 'playing' | 'won' | 'jammed';

export const DIRS: Dir[] = [
    'up', 'down', 'left', 'right',
    'up-left', 'up-right', 'down-left', 'down-right',
];

export const DIR_VEC: Record<Dir, { dx: number; dy: number }> = {
    'up': { dx: 0, dy: 1 },
    'down': { dx: 0, dy: -1 },
    'left': { dx: -1, dy: 0 },
    'right': { dx: 1, dy: 0 },
    'up-left': { dx: -1, dy: 1 },
    'up-right': { dx: 1, dy: 1 },
    'down-left': { dx: -1, dy: -1 },
    'down-right': { dx: 1, dy: -1 },
};

export const DIAGONAL_DIRS: Dir[] = ['up-left', 'up-right', 'down-left', 'down-right'];

export function isDiagonal(dir: Dir): boolean {
    return DIAGONAL_DIRS.indexOf(dir) >= 0;
}

export interface CarSpec {
    x: number;
    y: number;
    len: number;
    dir: Dir;
    color: string;
}

export interface GridSpec {
    w: number;
    h: number;
    blocked?: Array<[number, number] | { x: number; y: number }>;
}

export interface PictureSpec {
    palette: Record<string, string>;
    /** One string per row, top row first. */
    rows?: string[];
    /**
     * Run-length alternative to `rows`: one string per row (top first),
     * runs as `<count><char>` (e.g. "52B76G52B"); '.' runs are empty cells.
     * When present, `w`/`h` declare the grid size.
     */
    rle?: string[];
    w?: number;
    h?: number;
}

/** Generation-time measurements stored in the level file. */
export interface LevelMeta {
    seed?: number;
    family?: string;
    target?: number;
    difficulty?: number;
    fSmart?: number;
    rEarly?: number;
    pressure?: number;
    solverSlotsMin?: number;
    jamReachable?: boolean;
    solution?: number[];
    flagged?: boolean;
    /** Same-colour 4-connected region count in the picture (levels >= 101). */
    regions?: number;
}

export interface LevelSpec {
    id: number;
    name?: string;
    grid: GridSpec;
    roadCapacity?: number;
    /** Optional per-level override of cfg.takePerColumn. */
    takePerColumn?: number;
    picture: PictureSpec;
    cars: CarSpec[];
    meta?: LevelMeta;
}

export type TapResult =
    | { kind: 'ignored' }
    /** cells = driveable cells before the blocker; blockerId null = wall/blocked cell. */
    | { kind: 'bump'; cells: number; blockerId: number | null }
    | { kind: 'noRoom' }
    | { kind: 'exit'; cells: number };

export type GameEvent =
    | { type: 'joined'; carId: number }
    | { type: 'collect'; carId: number; col: number; color: string; count: number }
    | { type: 'carDone'; carId: number }
    | { type: 'colorDone'; color: string }
    | { type: 'win' }
    | { type: 'jam' };
