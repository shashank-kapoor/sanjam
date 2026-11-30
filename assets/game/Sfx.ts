/**
 * Sound effects: pre-rendered WAV clips in assets/resources/sfx/ (rendered
 * by tools/gen-sfx.mjs) played through AudioSource — one code path on web
 * and native. Mute state is owned by Meta (save.sound); AppRoot calls
 * setMuted. `unlock()` stays as a no-op-safe shim for existing call sites.
 */
import { AudioClip, AudioSource, Node, resources } from 'cc';

const MASTER = 0.35;
const NAMES = ['tap', 'button', 'exit', 'bump', 'noroom', 'carfull', 'jam', 'win', 'sand'];

class SfxImpl {
    private readonly clips = new Map<string, AudioClip>();
    private oneshot: AudioSource | null = null;
    private sandSrc: AudioSource | null = null;
    private sandLevel = 0;
    private muted = false;

    /** Load all clips and create the audio nodes under `parent`. */
    init(parent: Node): Promise<void> {
        return new Promise((res) => {
            resources.loadDir('sfx', AudioClip, (err, assets) => {
                if (err) {
                    console.error('failed to load sfx', err);
                    res();
                    return;
                }
                for (const a of assets) this.clips.set(a.name, a);
                const n = new Node('Sfx');
                parent.addChild(n);
                this.oneshot = n.addComponent(AudioSource);
                this.sandSrc = n.addComponent(AudioSource);
                const sand = this.clips.get('sand');
                if (sand) {
                    this.sandSrc.clip = sand;
                    this.sandSrc.loop = true;
                    this.sandSrc.volume = 0;
                }
                res();
            });
        });
    }

    get isMuted(): boolean {
        return this.muted;
    }

    setMuted(v: boolean): void {
        this.muted = v;
        if (v && this.sandSrc?.playing) this.sandSrc.stop();
    }

    /** No-op-safe shim kept for existing gesture call sites. */
    unlock(): void { /* clip-based path needs no context unlock */ }

    private play(name: string, vol: number): void {
        if (this.muted || !this.oneshot) return;
        const clip = this.clips.get(name);
        if (clip) this.oneshot.playOneShot(clip, vol * MASTER);
    }

    tap(): void { this.play('tap', 0.5); }
    button(): void { this.play('button', 0.35); }
    exit(): void { this.play('exit', 0.5); }
    bump(): void { this.play('bump', 0.4); }
    noRoom(): void { this.play('noroom', 0.4); }
    carFull(): void { this.play('carfull', 0.35); }
    jam(): void { this.play('jam', 0.4); }
    win(): void { this.play('win', 0.4); }
    /** Coin-arrival tick for the coin-fly burst. */
    coinTick(): void { this.play('button', 0.14); }

    /** Feed grains collected this frame and dt; call every frame. */
    feedSand(grains: number, dt: number): void {
        const inst = dt > 0 ? grains / dt : 0;
        this.sandLevel += (Math.min(1, inst / 300) - this.sandLevel) * Math.min(1, 8 * dt);
        const src = this.sandSrc;
        if (!src || !src.clip) return;
        const target = this.muted ? 0 : this.sandLevel * 0.5;
        src.volume = target;
        if (target > 0.01 && !src.playing) src.play();
        else if (target <= 0.001 && src.playing) src.stop();
    }

    /** Debug/state hook for verification scripts. */
    get sandPlaying(): boolean {
        return !!this.sandSrc?.playing;
    }
}

export const Sfx = new SfxImpl();
