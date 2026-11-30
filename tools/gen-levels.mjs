// Batch level generation:  npm run gen:levels -- --from 11 --to 100 [--jobs N]
// Deterministic per level number; re-runnable (overwrites files).
// Spawns one worker process per level (deterministic seeds inside).

import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
    const a = argv[i].replace(/^--/, '');
    const m = a.split('=');
    if (m.length > 1) args[m[0]] = m.slice(1).join('=');
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) args[m[0]] = argv[++i];
    else args[m[0]] = true;
}
const from = Number(args.from ?? 11);
const to = Number(args.to ?? 100);
const jobs = Number(args.jobs ?? 4);
const metaOnly = args.meta === true;

const ids = [];
for (let i = from; i <= to; i++) ids.push(i);
const results = [];
const t0 = Date.now();
let at = 0;

async function worker() {
    while (at < ids.length) {
        const id = ids[at++];
        const flag = metaOnly ? `--meta=${id}` : `--level=${id}`;
        const line = await new Promise((resolve) => {
            const p = spawn('node',
                ['--import', join(ROOT, 'ts-esm.mjs'), join(ROOT, 'gen-level-worker.mjs'), flag],
                { stdio: ['ignore', 'pipe', 'inherit'] });
            let buf = '';
            p.stdout.on('data', (d) => { buf += d; });
            p.on('close', (code) => {
                const last = buf.trim().split('\n').pop();
                try { resolve(JSON.parse(last)); }
                catch { resolve({ id, failed: true, spawnErr: code }); }
            });
        });
        results.push(line);
        console.log(`[${results.length}/${ids.length}] level ${id} ` +
            `${line.failed ? 'FAILED' : `${line.name ?? ''} diff=${line.difficulty} ` +
             `target=${line.target ?? '-'} ${line.flagged ? 'FLAGGED' : 'ok'} ${line.ms}ms`}`);
    }
}

await Promise.all(Array.from({ length: jobs }, worker));
results.sort((a, b) => a.id - b.id);

// table.csv for the report
mkdirSync('/tmp/pj/levels', { recursive: true });
const csv = ['n,name,grid,cars,colours,cap,target,difficulty,fSmart,rEarly,pressure,slotsMin,attempts,flagged,ms']
    .concat(results.map(r => [
        r.id, r.name ?? '', r.grid ?? '', r.cars ?? '', r.colors ?? '', r.cap ?? '',
        r.target ?? '', r.difficulty ?? '', r.fSmart ?? '', r.rEarly ?? '',
        r.pressure ?? '', r.slotsMin ?? '', r.attempts ?? '', r.flagged ? 'yes' : '', r.ms ?? '',
    ].join(',')));
writeFileSync('/tmp/pj/levels/table.csv', csv.join('\n') + '\n');
console.log(`\nwrote /tmp/pj/levels/table.csv — ${results.filter(r => r.failed).length} failed, ` +
    `${results.filter(r => r.flagged).length} flagged, total ${((Date.now() - t0) / 1000).toFixed(0)}s`);
