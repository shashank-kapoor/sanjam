// Worker: generate ONE level deterministically, write its JSON + print a
// result line. Run under: node --import tools/ts-esm.mjs tools/gen-level-worker.mjs
//   --level=N          generate level N (11..100)
//   --meta=N           compute meta for the existing level N file only

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { genLevel, fullMeta } from './gen/level.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = join(ROOT, 'assets', 'resources', 'levels');
const args = {};
for (const a of process.argv.slice(2)) {
    const m = a.replace(/^--/, '').split('=');
    args[m[0]] = m[1] ?? true;
}
const file = (id) => join(LEVELS, `level_${String(id).padStart(3, '0')}.json`);
const t0 = Date.now();

if (args.meta !== undefined) {
    const id = Number(args.meta);
    const level = JSON.parse(readFileSync(file(id), 'utf8'));
    const oldMeta = level.meta ?? {};
    const meta = { ...oldMeta, ...fullMeta(id, level, oldMeta) };
    delete meta.solvable; // validity lives in the tests, not the file
    delete meta.solverNodes;
    level.meta = meta;
    writeFileSync(file(id), JSON.stringify(level, null, 2) + '\n');
    console.log(JSON.stringify({ id, metaOnly: true, difficulty: meta.difficulty, ms: Date.now() - t0 }));
} else {
    const id = Number(args.level);
    const out = genLevel(id);
    if (!out) {
        console.log(JSON.stringify({ id, failed: true, ms: Date.now() - t0 }));
        process.exit(3);
    }
    const { level, meta, attempts, flagged } = out;
    const nodes = meta.solverNodes;
    delete meta.solvable; // validity lives in the tests, not the file
    delete meta.solverNodes;
    level.meta = meta;
    writeFileSync(file(id), JSON.stringify(level, null, 2) + '\n');
    const fill = (level.cars.reduce((a, c) => a + c.len, 0)
        + (level.grid.blocked?.length ?? 0)) / (level.grid.w * level.grid.h);
    console.log(JSON.stringify({
        id, name: level.name, grid: `${level.grid.w}x${level.grid.h}`,
        cars: level.cars.length, fill: Math.round(fill * 1000) / 10, cap: level.roadCapacity,
        colors: new Set(level.cars.map(c => c.color)).size,
        regions: meta.regions, nodes,
        attempts, flagged, difficulty: meta.difficulty, fSmart: meta.fSmart,
        rEarly: meta.rEarly, pressure: meta.pressure, target: meta.target,
        slotsMin: meta.solverSlotsMin, ms: Date.now() - t0,
    }));
}
