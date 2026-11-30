import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { LevelSpec } from '../assets/core/types';
import type { Game } from '../assets/core/Game';

declare const process: { cwd(): string };

// tests run from the project root (npm test)
const LEVELS_DIR = join(process.cwd(), 'assets', 'resources', 'levels');

export function loadLevels(): LevelSpec[] {
    return readdirSync(LEVELS_DIR)
        .filter(f => f.endsWith('.json'))
        .sort()
        .map(f => JSON.parse(readFileSync(join(LEVELS_DIR, f), 'utf-8')) as LevelSpec);
}

export function loadLevel(id: number): LevelSpec {
    const found = loadLevels().find(l => l.id === id);
    if (!found) throw new Error(`no level with id ${id}`);
    return found;
}

/** The spec's exact worked example (kept small on purpose). */
export function loadBlueTrap(): LevelSpec {
    const path = join(process.cwd(), 'tests', 'fixtures', 'blue_trap.json');
    return JSON.parse(readFileSync(path, 'utf-8')) as LevelSpec;
}

/** Step until the sim reaches a settled state (with a safety cap). */
export function settle(game: Game): void {
    const cap = Math.max(game.ticksPerLap * 4, 200000);
    let guard = 0;
    while (!game.settled && guard++ < cap) game.step();
}

/** Deterministic serialization of solve-relevant state. */
export function snapshot(game: Game): string {
    return JSON.stringify({
        tick: game.tick,
        status: game.status,
        cars: game.cars.map(c => [c.state, c.load, c.capacity, Math.round(c.s * 1e6)]),
        sand: { hash: game.picture.grid.hash(), serial: game.picture.grid.serial, h: Array.from(game.picture.grid.height) },
    });
}
