#!/usr/bin/env node
/** Verify rendered SFX clips: duration, peak, RMS — none silent, none clipped. */
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'assets/resources/sfx';
let bad = 0;
for (const f of readdirSync(DIR).filter(f => f.endsWith('.wav')).sort()) {
    const b = readFileSync(`${DIR}/${f}`);
    const sr = b.readUInt32LE(24);
    const dataOff = 44; // canonical header from gen-sfx.mjs
    const n = (b.length - dataOff) / 2;
    let peak = 0, rms = 0;
    for (let i = 0; i < n; i++) {
        const s = b.readInt16LE(dataOff + i * 2) / 32768;
        peak = Math.max(peak, Math.abs(s));
        rms += s * s;
    }
    rms = Math.sqrt(rms / n);
    const silent = rms < 0.005, clipped = peak >= 0.999;
    if (silent || clipped) bad++;
    console.log(`${f.padEnd(14)} ${(n / sr).toFixed(3)}s  peak=${peak.toFixed(3)}  rms=${rms.toFixed(3)}${silent ? '  SILENT' : ''}${clipped ? '  CLIPPED' : ''}`);
}
process.exit(bad ? 1 : 0);
