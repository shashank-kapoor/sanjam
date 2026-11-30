#!/usr/bin/env node
/**
 * Sand Jam SFX renderer — offline synthesis of every game sound to
 * 16-bit mono 44.1 kHz WAV in assets/resources/sfx/. Mirrors the
 * WebAudio parameters in assets/game/Sfx.ts (one code path on all
 * platforms: clips + AudioSource). Peak-normalised to -3 dBFS.
 */
import { writeFileSync, mkdirSync } from 'node:fs';

const SR = 44100;
const OUT = 'assets/resources/sfx';
mkdirSync(OUT, { recursive: true });

const mulberry32 = (a) => () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rng = mulberry32(1234567);
const noiseSample = () => rng() * 2 - 1;

/** Oscillator waveform at phase (cycles, float). */
function osc(type, ph) {
    const p = ph - Math.floor(ph);
    switch (type) {
        case 'sine': return Math.sin(2 * Math.PI * p);
        case 'square': return p < 0.5 ? 1 : -1;
        case 'sawtooth': return 2 * p - 1;
        case 'triangle': return 4 * Math.abs(p - 0.5) - 1;
        default: return 0;
    }
}

/** RBJ biquad (lowpass or constant-peak-gain bandpass, matching WebAudio). */
class Biquad {
    constructor(type, freq, q = 0.707) {
        const w0 = 2 * Math.PI * freq / SR;
        const alpha = Math.sin(w0) / (2 * q);
        const cos = Math.cos(w0);
        let b0, b1, b2;
        if (type === 'lowpass') {
            b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
        } else { // bandpass, 0 dB peak gain
            b0 = alpha; b1 = 0; b2 = -alpha;
        }
        const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
        this.b = [b0 / a0, b1 / a0, b2 / a0];
        this.a = [a1 / a0, a2 / a0];
        this.x1 = this.x2 = this.y1 = this.y2 = 0;
    }
    step(x) {
        const y = this.b[0] * x + this.b[1] * this.x1 + this.b[2] * this.x2
            - this.a[0] * this.y1 - this.a[1] * this.y2;
        this.x2 = this.x1; this.x1 = x;
        this.y2 = this.y1; this.y1 = y;
        return y;
    }
}

/** One enveloped oscillator, mixed into buf starting at t0 (seconds). */
function tone(buf, type, f0, f1, t0, dur, vol, lp = 0) {
    const n = Math.ceil(dur * SR);
    const start = Math.round(t0 * SR);
    const filt = lp > 0 ? new Biquad('lowpass', lp) : null;
    const atk = Math.round(0.008 * SR);
    let ph = 0, freq = f0;
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        // exponential frequency ramp f0 -> f1 over dur
        const target = f1 !== f0 ? f0 * Math.pow(f1 / f0, t / dur) : f0;
        freq += (target - freq) * 0.5;
        ph += freq / SR;
        // envelope: linear attack 8 ms, exp decay to 0.0008 at dur
        const g = i < atk
            ? vol * (i / atk)
            : vol * Math.pow(0.0008 / vol, (t - 0.008) / (dur - 0.008));
        let s = osc(type, ph) * g;
        if (filt) s = filt.step(s);
        const j = start + i;
        if (j < buf.length) buf[j] += s;
    }
}

/** Band-passed noise burst mixed into buf. */
function whoosh(buf, dur, freq, vol, t0 = 0, q = 0.8) {
    const n = Math.ceil(dur * SR);
    const start = Math.round(t0 * SR);
    const filt = new Biquad('bandpass', freq, q);
    const atk = Math.round(dur * 0.25 * SR);
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        const g = i < atk
            ? vol * (i / atk)
            : vol * Math.pow(0.0008 / vol, (t - dur * 0.25) / (dur * 0.75));
        const j = start + i;
        if (j < buf.length) buf[j] += filt.step(noiseSample()) * g;
    }
}

const CLIPS = {
    tap: (b) => tone(b, 'triangle', 1400, 900, 0, 0.05, 0.5),
    button: (b) => tone(b, 'triangle', 900, 700, 0, 0.045, 0.35),
    exit: (b) => whoosh(b, 0.28, 900, 0.5),
    bump: (b) => {
        tone(b, 'square', 392, 392, 0, 0.16, 0.28, 900);
        tone(b, 'square', 415, 415, 0, 0.16, 0.28, 900);
        tone(b, 'sine', 110, 60, 0, 0.10, 0.6);
    },
    noroom: (b) => {
        tone(b, 'sine', 220, 220, 0, 0.09, 0.4);
        tone(b, 'sine', 180, 180, 0.12, 0.10, 0.4);
    },
    carfull: (b) => {
        tone(b, 'sine', 660, 660, 0, 0.09, 0.35);
        tone(b, 'sine', 990, 990, 0.09, 0.14, 0.35);
    },
    jam: (b) => tone(b, 'sawtooth', 220, 90, 0, 0.4, 0.4, 500),
    win: (b) => [523, 659, 784, 1047]
        .forEach((f, i) => tone(b, 'triangle', f, f, i * 0.11, 0.22, 0.4)),
};

/** 2 s seamlessly-loopable sand hiss (band-passed noise, 4 kHz, Q .5). */
function sandLoop() {
    const N = 2 * SR, X = Math.round(0.06 * SR); // 60 ms crossfade
    const raw = new Float32Array(N + X);
    const filt = new Biquad('bandpass', 4000, 0.5);
    for (let i = 0; i < raw.length; i++) raw[i] = filt.step(noiseSample());
    const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        buf[i] = i < X ? raw[i] * (i / X) + raw[N + i] * (1 - i / X) : raw[i];
    }
    return buf;
}

function normalise(buf, peak = Math.pow(10, -3 / 20)) {
    let m = 0;
    for (const s of buf) m = Math.max(m, Math.abs(s));
    if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
    return buf;
}

function writeWav(name, buf) {
    const n = buf.length;
    const out = Buffer.alloc(44 + n * 2);
    out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4);
    out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16);
    out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); // PCM mono
    out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 2, 28);
    out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
    out.write('data', 36); out.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
        out.writeInt16LE(Math.max(-1, Math.min(1, buf[i])) * 32767 | 0, 44 + i * 2);
    }
    writeFileSync(`${OUT}/${name}.wav`, out);
    let rms = 0;
    for (const s of buf) rms += s * s;
    console.log(`wrote ${name}.wav  ${(n / SR).toFixed(3)}s  rms=${Math.sqrt(rms / n).toFixed(3)}`);
}

for (const [name, fn] of Object.entries(CLIPS)) {
    const buf = new Float32Array(Math.ceil(1.6 * SR));
    fn(buf);
    // trim trailing silence beyond 5 ms
    let last = buf.length - 1;
    while (last > 0 && Math.abs(buf[last]) < 1e-4) last--;
    writeWav(name, normalise(buf.subarray(0, Math.min(buf.length, last + Math.round(0.005 * SR)))));
}
writeWav('sand', normalise(sandLoop()));
console.log('done');
