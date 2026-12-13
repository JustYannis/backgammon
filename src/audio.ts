// Alle Geräusche live mit WebAudio erzeugt: Würfel, Klacken der Steine, Kaminfeuer, kleine Melodien.
// Dazu Hintergrundmusik am Kamin (mp3, Endlosschleife), die über dieselbe Hauptlautstärke läuft.
import musicUrl from './assets/fireplace-music.mp3';

/** Lautstärke der Musik im Verhältnis zu den Geräuschen */
const MUSIC_VOL = 0.3;

export class Audio {
  ctx: AudioContext | null = null;
  muted = false;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private fireGain!: GainNode;
  private hidden = false;
  private crackleT = 0;
  private duck = 1;
  private music: HTMLAudioElement | null = null;
  /** true: Musik hängt am WebAudio-Graphen (Hauptlautstärke gilt), sonst eigene Lautstärke */
  private musicRouted = false;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.syncMusic();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.level();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.startMusic();
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // leises Rauschen des Kamins
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0.05;
    src.connect(lp).connect(this.fireGain).connect(this.master);
    src.start();
  }

  private level() {
    return this.muted || this.hidden ? 0 : 0.75 * this.duck;
  }

  private sync() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.05);
    this.syncMusic();
  }

  /** Musik erst nach dem ersten Tippen laden und starten (Browser erlauben Ton erst dann; das Spiel lädt so nicht langsamer) */
  private startMusic() {
    if (!this.ctx || this.music) return;
    const el = document.createElement('audio');
    el.src = musicUrl;
    el.loop = true;
    el.preload = 'auto';
    this.music = el;
    try {
      const g = this.ctx.createGain();
      g.gain.value = MUSIC_VOL;
      this.ctx.createMediaElementSource(el).connect(g).connect(this.master);
      this.musicRouted = true;
    } catch {
      el.volume = MUSIC_VOL * 0.75;
    }
    this.syncMusic();
  }

  /** stumm, Werbung oder Tab im Hintergrund: Musik anhalten (spart Akku), sonst weiterspielen */
  private syncMusic() {
    const el = this.music;
    if (!el) return;
    const on = this.level() > 0;
    if (!this.musicRouted) el.muted = !on;
    if (on && el.paused) el.play().catch(() => {});
    else if (!on && !el.paused) el.pause();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.sync();
  }

  setHidden(h: boolean) {
    this.hidden = h;
    this.sync();
  }

  /** während Werbung stumm */
  setDuck(d: number) {
    this.duck = d;
    this.sync();
  }

  private burst(t: number, dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  private tone(t: number, freq: number, dur: number, vol: number, type: OscillatorType = 'sine', slide = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Würfel schütteln */
  shake() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 9; i++) this.burst(t + i * 0.035 + Math.random() * 0.02, 0.05, 2600 + Math.random() * 1800, 3, 0.35);
  }

  /** Würfel schlägt auf */
  bounce() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.07, 1800 + Math.random() * 900, 4, 0.5);
    this.tone(t, 160 + Math.random() * 40, 0.08, 0.25, 'sine', 0.6);
  }

  /** Stein setzt auf */
  place() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.06, 1300 + Math.random() * 300, 6, 0.7);
    this.tone(t, 420 + Math.random() * 60, 0.07, 0.3, 'triangle', 0.7);
  }

  hit() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.09, 900, 3, 0.9);
    this.tone(t, 220, 0.18, 0.45, 'triangle', 0.5);
    this.burst(t + 0.05, 0.12, 2400, 2, 0.4);
  }

  off() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 784, 0.25, 0.18);
    this.tone(t + 0.07, 1175, 0.3, 0.14);
  }

  click() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 660, 0.06, 0.16, 'triangle');
  }

  /** du bist dran */
  turn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 523, 0.18, 0.12);
    this.tone(t + 0.09, 784, 0.22, 0.12);
  }

  coin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 988, 0.12, 0.16, 'square');
    this.tone(t + 0.06, 1319, 0.2, 0.14, 'square');
  }

  pop() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 440, 0.12, 0.2, 'sine', 2.2);
  }

  win() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(t + i * 0.11, f, 0.32, 0.16, 'triangle'));
  }

  lose() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 349, 311, 262].forEach((f, i) => this.tone(t + i * 0.16, f, 0.4, 0.14, 'triangle'));
  }

  /** jedes Bild: Kaminknistern */
  update(dt: number, fireNear: boolean) {
    if (!this.ctx) return;
    this.fireGain.gain.setTargetAtTime(fireNear ? 0.07 : 0.035, this.ctx.currentTime, 0.4);
    this.crackleT -= dt;
    if (this.crackleT <= 0) {
      this.crackleT = 0.05 + Math.random() * 0.4;
      const t = this.ctx.currentTime;
      this.burst(t, 0.02 + Math.random() * 0.03, 1500 + Math.random() * 3000, 1.5, (fireNear ? 0.12 : 0.05) * Math.random());
    }
  }
}

export const audio = new Audio();
