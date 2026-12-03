export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.7;
    this.ambientNodes = [];
    this.lastShot = 0;
    this.noise = null;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 20;
      this.comp.ratio.value = 5;
      this.comp.attack.value = 0.003;
      this.comp.release.value = 0.25;
      this.master.connect(this.comp).connect(this.ctx.destination);
      this.buildNoise();
      this.ready = true;
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { console.warn('Audio unavailable', e); }
  }

  buildNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  t() { return this.ctx ? this.ctx.currentTime : 0; }

  noiseBurst({ dur = 0.2, gain = 0.4, type = 'lowpass', freq = 800, q = 0.7, attack = 0.002, decay = null, pan = 0 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (decay || dur));
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; src.connect(f).connect(g).connect(p).connect(this.master); }
    else src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  tone({ freq = 440, dur = 0.2, gain = 0.15, type = 'sine', slide = null, delay = 0 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  shot(weapon, distance = 0) {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastShot < 45) return;
    this.lastShot = now;
    const heavy = weapon === 'awm' ? 1.25 : weapon === 'svd' ? 0.8 : 1;
    const far = clamp01(distance / 300);
    this.noiseBurst({ dur: 0.34, gain: 0.75 / (1 + far * 1.6) * heavy, type: 'lowpass', freq: 2600 - far * 1200, q: 0.8, attack: 0.001, decay: 0.22, pan: 0 });
    this.tone({ freq: 120 * heavy, dur: 0.28, gain: 0.28 / (1 + far), type: 'triangle', slide: 42 });
    // crack
    this.noiseBurst({ dur: 0.1, gain: 0.32 / (1 + far), type: 'bandpass', freq: 3400, q: 1.2, attack: 0.001, decay: 0.07 });
    // distant tail
    if (distance > 0) {
      setTimeout(() => {
        this.noiseBurst({ dur: 0.7, gain: 0.16 / (1 + far), type: 'lowpass', freq: 500, q: .4, attack: .02, decay: .6 });
      }, Math.min(900, distance * 2.2));
    }
  }

  enemyShot(distance = 100) {
    if (!this.ready) return;
    const g = Math.max(0.035, 0.32 / (1 + distance / 55));
    this.noiseBurst({ dur: .3, gain: g, type: 'lowpass', freq: 1700, q: .7, attack: .002, decay: .18 });
    this.tone({ freq: 90, dur: .2, gain: g * .6, type: 'triangle', slide: 40 });
    setTimeout(() => this.noiseBurst({ dur: .45, gain: g * .3, type: 'lowpass', freq: 380, q: .4, attack: .03, decay: .4 }), 90);
  }

  bolt() {
    if (!this.ready) return;
    this.noiseBurst({ dur: .07, gain: .12, type: 'bandpass', freq: 2400, q: 2, attack: .001, decay: .05 });
    setTimeout(() => {
      this.noiseBurst({ dur: .08, gain: .10, type: 'bandpass', freq: 1600, q: 2, attack: .001, decay: .06 });
      this.tone({ freq: 180, dur: .05, gain: .05, type: 'square' });
    }, 220);
    setTimeout(() => this.noiseBurst({ dur: .05, gain: .12, type: 'highpass', freq: 3000, q: 1, attack: .001, decay: .04 }), 460);
  }

  reload() {
    if (!this.ready) return;
    const seq = [[0, 1600, .12], [260, 900, .12], [780, 2200, .08], [1080, 1300, .1], [1450, 2600, .1]];
    for (const [d, f, g] of seq) setTimeout(() => {
      this.noiseBurst({ dur: .06, gain: g, type: 'bandpass', freq: f, q: 2, attack: .001, decay: .05 });
    }, d);
  }

  dryFire() {
    if (!this.ready) return;
    this.noiseBurst({ dur: .04, gain: .16, type: 'highpass', freq: 3200, q: 1, attack: .001, decay: .03 });
  }

  footstep(crouched = false, wet = false) {
    if (!this.ready) return;
    const g = crouched ? 0.035 : 0.075;
    this.noiseBurst({ dur: .12, gain: g, type: 'lowpass', freq: wet ? 1500 : 700, q: .5, attack: .003, decay: .1 });
    if (wet) this.noiseBurst({ dur: .1, gain: g * .6, type: 'highpass', freq: 3000, q: .7, attack: .002, decay: .08 });
  }

  impact(distance = 50) {
    if (!this.ready) return;
    const g = Math.max(.02, .14 / (1 + distance / 40));
    this.noiseBurst({ dur: .1, gain: g, type: 'lowpass', freq: 900, q: .6, attack: .001, decay: .08 });
  }

  whiz() {
    if (!this.ready) return;
    this.noiseBurst({ dur: .22, gain: .08, type: 'bandpass', freq: 2200, q: 4, attack: .005, decay: .18 });
  }

  hitmarker(head = false) {
    if (!this.ready) return;
    this.tone({ freq: head ? 1560 : 980, dur: .055, gain: .08, type: 'square', slide: head ? 2200 : 1300 });
  }

  killConfirm() {
    if (!this.ready) return;
    this.tone({ freq: 520, dur: .12, gain: .06, type: 'triangle', slide: 780 });
    setTimeout(() => this.tone({ freq: 780, dur: .16, gain: .05, type: 'triangle', slide: 1040 }), 90);
  }

  explosion(distance = 50) {
    if (!this.ready) return;
    const g = Math.max(.15, .8 / (1 + distance / 70));
    this.noiseBurst({ dur: 1.1, gain: g, type: 'lowpass', freq: 380, q: .5, attack: .002, decay: .9 });
    this.tone({ freq: 65, dur: .9, gain: g * .8, type: 'sine', slide: 26 });
    this.noiseBurst({ dur: .4, gain: g * .4, type: 'highpass', freq: 1800, q: .5, attack: .001, decay: .3 });
  }

  alert() {
    if (!this.ready) return;
    this.tone({ freq: 660, dur: .09, gain: .06, type: 'square' });
    setTimeout(() => this.tone({ freq: 880, dur: .12, gain: .06, type: 'square' }), 110);
  }

  radio() {
    if (!this.ready) return;
    this.noiseBurst({ dur: .3, gain: .04, type: 'bandpass', freq: 1300, q: 2, attack: .01, decay: .25 });
    this.tone({ freq: 420, dur: .1, gain: .03, type: 'square', slide: 380 });
  }

  thunder(delay = 0) {
    if (!this.ready) return;
    setTimeout(() => {
      this.noiseBurst({ dur: 2.4, gain: .26, type: 'lowpass', freq: 210, q: .4, attack: .3, decay: 2.2, pan: (Math.random() - .5) * .8 });
    }, delay);
  }

  heartbeat() {
    if (!this.ready) return;
    this.tone({ freq: 72, dur: .12, gain: .18, type: 'sine', slide: 48 });
    setTimeout(() => this.tone({ freq: 64, dur: .14, gain: .13, type: 'sine', slide: 42 }), 170);
  }

  uiClick() {
    if (!this.ready) return;
    this.tone({ freq: 1100, dur: .035, gain: .03, type: 'square', slide: 900 });
  }

  uiHover() {
    if (!this.ready) return;
    this.tone({ freq: 1800, dur: .018, gain: .012, type: 'sine' });
  }

  missionComplete() {
    if (!this.ready) return;
    const notes = [392, 523, 659, 784];
    notes.forEach((f, i) => setTimeout(() => this.tone({ freq: f, dur: .55, gain: .05, type: 'triangle' }), i * 160));
  }

  missionFailed() {
    if (!this.ready) return;
    this.tone({ freq: 180, dur: 1.2, gain: .08, type: 'sawtooth', slide: 62 });
  }

  ambient(weather = 'clear', timeKey = 'day') {
    if (!this.ready) return;
    this.stopAmbient();
    const ctx = this.ctx, t = ctx.currentTime;
    // wind bed
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = weather === 'rain' ? 700 : 420; f.Q.value = .4;
    const g = ctx.createGain(); g.gain.value = weather === 'snow' ? .07 : weather === 'rain' ? .06 : .032;
    src.connect(f).connect(g).connect(this.master); src.start(t);
    const nodes = [src, g];
    if (weather === 'rain' || weather === 'snow') {
      const src2 = ctx.createBufferSource(); src2.buffer = this.noise; src2.loop = true;
      const f2 = ctx.createBiquadFilter(); f2.type = weather === 'rain' ? 'highpass' : 'bandpass'; f2.frequency.value = weather === 'rain' ? 2400 : 500; f2.Q.value = .4;
      const g2 = ctx.createGain(); g2.gain.value = weather === 'rain' ? .075 : .028;
      src2.connect(f2).connect(g2).connect(this.master); src2.start(t);
      nodes.push(src2, g2);
    }
    if (timeKey === 'night') {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 4200;
      const og = ctx.createGain(); og.gain.value = 0.0025;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.14;
      const lg = ctx.createGain(); lg.gain.value = .0018;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(this.master); o.start(t); lfo.start(t);
      nodes.push(o, og, lfo, lg);
    }
    this.ambientNodes = nodes;
  }

  stopAmbient() {
    for (const n of this.ambientNodes) { try { n.stop?.(); n.disconnect?.(); } catch {} }
    this.ambientNodes = [];
  }
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
