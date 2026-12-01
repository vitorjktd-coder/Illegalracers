import { clamp, lerp } from './utils.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.ready = false;
    this.master = null;
    this.noiseBuffer = null;
    this.car = null;
    this.profile = null;
    this.prevThrottle = 0;
    this.prevBoost = 0;
    this.prevGear = 1;
    this.sirenPhase = 0;
    this.musicStep = 0;
    this.musicNext = 0;
    this.musicTimer = null;
    this.musicMode = 'menu';
    this.bovCooldown = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? .82 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = .004; comp.release.value = .18;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.noiseBuffer = this.makeNoise(2.5);
    this.buildEngine();
    this.buildAmbient();
    this.buildMusic();
    this.ready = true;
    if (ctx.state === 'suspended') ctx.resume();
  }

  makeNoise(seconds = 2) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  makeDistortion(amount = 2.2) {
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * 2 / n - 1;
      curve[i] = Math.tanh(x * amount);
    }
    return curve;
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 700; this.engineFilter.Q.value = 1.2;
    const shaper = ctx.createWaveShaper(); shaper.curve = this.makeDistortion(2.4); shaper.oversample = '2x';
    const mix = ctx.createGain(); mix.gain.value = .34;
    shaper.connect(this.engineFilter); this.engineFilter.connect(mix); mix.connect(this.engineGain); this.engineGain.connect(this.master);

    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscC = ctx.createOscillator(); this.oscC.type = 'sawtooth';
    this.oscD = ctx.createOscillator(); this.oscD.type = 'sine';
    this.gA = ctx.createGain(); this.gA.gain.value = .38;
    this.gB = ctx.createGain(); this.gB.gain.value = .16;
    this.gC = ctx.createGain(); this.gC.gain.value = .2;
    this.gD = ctx.createGain(); this.gD.gain.value = .5;
    this.oscA.connect(this.gA); this.gA.connect(shaper);
    this.oscB.connect(this.gB); this.gB.connect(shaper);
    this.oscC.connect(this.gC); this.gC.connect(shaper);
    this.oscD.connect(this.gD); this.gD.connect(shaper);
    this.oscA.start(); this.oscB.start(); this.oscC.start(); this.oscD.start();

    // intake / exhaust noise
    this.engineNoise = ctx.createBufferSource(); this.engineNoise.buffer = this.noiseBuffer; this.engineNoise.loop = true;
    this.engineNoiseFilter = ctx.createBiquadFilter(); this.engineNoiseFilter.type = 'bandpass'; this.engineNoiseFilter.frequency.value = 900; this.engineNoiseFilter.Q.value = .7;
    this.engineNoiseGain = ctx.createGain(); this.engineNoiseGain.gain.value = 0;
    this.engineNoise.connect(this.engineNoiseFilter); this.engineNoiseFilter.connect(this.engineNoiseGain); this.engineNoiseGain.connect(this.master);
    this.engineNoise.start();

    // turbo whistle
    this.turboOsc = ctx.createOscillator(); this.turboOsc.type = 'sine'; this.turboOsc.frequency.value = 1300;
    this.turboGain = ctx.createGain(); this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain); this.turboGain.connect(this.master); this.turboOsc.start();

    // supercharger whine
    this.whineOsc = ctx.createOscillator(); this.whineOsc.type = 'triangle'; this.whineOsc.frequency.value = 2200;
    this.whineGain = ctx.createGain(); this.whineGain.gain.value = 0;
    this.whineOsc.connect(this.whineGain); this.whineGain.connect(this.master); this.whineOsc.start();

    // tire squeal
    this.tireNoise = ctx.createBufferSource(); this.tireNoise.buffer = this.noiseBuffer; this.tireNoise.loop = true;
    this.tireFilter = ctx.createBiquadFilter(); this.tireFilter.type = 'bandpass'; this.tireFilter.frequency.value = 1700; this.tireFilter.Q.value = 4;
    this.tireGain = ctx.createGain(); this.tireGain.gain.value = 0;
    this.tireNoise.connect(this.tireFilter); this.tireFilter.connect(this.tireGain); this.tireGain.connect(this.master);
    this.tireNoise.start();

    // wind
    this.windNoise = ctx.createBufferSource(); this.windNoise.buffer = this.noiseBuffer; this.windNoise.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 1000;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windNoise.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    this.windNoise.start();

    // nitro hiss
    this.nitroNoise = ctx.createBufferSource(); this.nitroNoise.buffer = this.noiseBuffer; this.nitroNoise.loop = true;
    this.nitroFilter = ctx.createBiquadFilter(); this.nitroFilter.type = 'highpass'; this.nitroFilter.frequency.value = 2400;
    this.nitroGain = ctx.createGain(); this.nitroGain.gain.value = 0;
    this.nitroNoise.connect(this.nitroFilter); this.nitroFilter.connect(this.nitroGain); this.nitroGain.connect(this.master);
    this.nitroNoise.start();
  }

  buildAmbient() {
    const ctx = this.ctx;
    this.sirenGain = ctx.createGain(); this.sirenGain.gain.value = 0;
    this.sirenPan = ctx.createStereoPanner(); this.sirenPan.pan.value = 0;
    this.sirenOsc = ctx.createOscillator(); this.sirenOsc.type = 'square'; this.sirenOsc.frequency.value = 780;
    this.sirenFilter = ctx.createBiquadFilter(); this.sirenFilter.type = 'bandpass'; this.sirenFilter.frequency.value = 820; this.sirenFilter.Q.value = 1.1;
    this.sirenOsc.connect(this.sirenFilter); this.sirenFilter.connect(this.sirenGain); this.sirenGain.connect(this.sirenPan); this.sirenPan.connect(this.master);
    this.sirenOsc.start();
    this.sirenSecond = ctx.createOscillator(); this.sirenSecond.type = 'sawtooth'; this.sirenSecond.frequency.value = 1040;
    this.sirenSecondGain = ctx.createGain(); this.sirenSecondGain.gain.value = .25;
    this.sirenSecond.connect(this.sirenSecondGain); this.sirenSecondGain.connect(this.sirenFilter); this.sirenSecond.start();
  }

  buildMusic() {
    this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = .14;
    this.musicFilter = this.ctx.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 3200;
    this.musicBus.connect(this.musicFilter); this.musicFilter.connect(this.master);
    this.musicNext = this.ctx.currentTime + .15;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 90);
  }

  scheduleMusic() {
    if (!this.ctx || !this.enabled || this.musicMode === 'off') return;
    const ctx = this.ctx;
    const stepDur = 60 / 112 / 4;
    while (this.musicNext < ctx.currentTime + .18) {
      const t = this.musicNext;
      const step = this.musicStep % 64;
      const bar = Math.floor(step / 16);
      const beat = step % 16;
      const bassNotes = [55, 43.65, 65.41, 49];
      // driving kick
      if (beat % 4 === 0) this.kick(t, bar === 3 ? .9 : .72);
      if (beat === 4 || beat === 12) this.snare(t, .42);
      if (beat % 2 === 1) this.hat(t, .12);
      if (beat === 14 && bar === 3) this.hat(t, .22);
      // bass pulse
      if (beat % 2 === 0 || bar === 3) this.bass(t, bassNotes[bar], stepDur * .9, .28);
      // arp
      const arp = [220, 261.63, 329.63, 392, 329.63, 261.63, 196, 261.63];
      if (bar >= 1 && (step % 2 === 0)) this.lead(t, arp[(step + bar * 3) % arp.length] * (bar === 3 ? 1.5 : 1), stepDur * .7, .055);
      if (bar === 2 && beat === 8) this.pad(t, 174.61, 2.2, .035);
      this.musicNext += stepDur;
      this.musicStep++;
    }
  }

  kick(t, vol = .8) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain();
    o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(42, t + .13);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + .24);
  }
  snare(t, vol = .4) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = .8;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .17);
    src.connect(f); f.connect(g); g.connect(this.musicBus); src.start(t); src.stop(t + .18);
  }
  hat(t, vol = .1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7800;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .045);
    src.connect(f); f.connect(g); g.connect(this.musicBus); src.start(t); src.stop(t + .06);
  }
  bass(t, freq, dur, vol = .25) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280; f.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + .03);
  }
  lead(t, freq, dur, vol = .05) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + .03);
  }
  pad(t, freq, dur, vol = .03) {
    const ctx = this.ctx;
    for (const det of [-4, 4]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + .5); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(f); f.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + .05);
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? .82 : 0, this.ctx.currentTime, .04);
  }

  setMusicMode(mode) {
    this.musicMode = mode;
    if (!this.ctx || !this.musicBus) return;
    const target = mode === 'race' ? .15 : mode === 'menu' ? .1 : 0;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, .4);
    this.musicFilter.frequency.setTargetAtTime(mode === 'race' ? 3600 : 2400, this.ctx.currentTime, .5);
  }

  setCar(def) {
    this.car = def;
    const s = def.engine.sound;
    this.profile = def.engine.profile;
    if (!this.ready) return;
    this.oscA.type = s.rasp > .4 ? 'sawtooth' : 'sawtooth';
    this.oscB.type = s.rasp > .4 ? 'square' : 'sawtooth';
    this.gC.gain.setTargetAtTime(s.rasp > .4 ? .24 : .16, this.ctx.currentTime, .1);
    this.oscA.detune.setTargetAtTime(s.rasp > .4 ? -9 : -5, this.ctx.currentTime, .1);
    this.oscB.detune.setTargetAtTime(s.rasp > .4 ? 11 : 6, this.ctx.currentTime, .1);
  }

  updateEngine(state) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const def = this.car;
    if (!def) return;
    const s = def.engine.sound;
    const rpm = clamp(state.rpm || 900, 500, def.engine.redline);
    const rpmNorm = rpm / def.engine.redline;
    const throttle = clamp(state.throttle || 0, 0, 1);
    const boost = clamp(state.boost || 0, 0, 1);
    const speed = Math.abs(state.speed || 0);
    const gear = state.gear || 1;
    const idle = .045;
    const base = (25 + rpm * .0125) * s.base;
    this.oscA.frequency.setTargetAtTime(base * 2.01, ctx.currentTime, .012);
    this.oscB.frequency.setTargetAtTime(base * 2.025, ctx.currentTime, .012);
    this.oscC.frequency.setTargetAtTime(base * 3.51, ctx.currentTime, .012);
    this.oscD.frequency.setTargetAtTime(base * .5, ctx.currentTime, .012);
    const cutoff = 260 + throttle * 1500 + rpmNorm * 2200 + boost * 550;
    this.engineFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, .035);
    const load = idle + throttle * .2 + rpmNorm * .07 + boost * .05;
    this.engineGain.gain.setTargetAtTime(clamp(load, 0, .32), ctx.currentTime, .035);
    this.engineNoiseFilter.frequency.setTargetAtTime(600 + rpmNorm * 1500 + throttle * 400, ctx.currentTime, .04);
    this.engineNoiseGain.gain.setTargetAtTime(.015 + throttle * .045 + boost * .02, ctx.currentTime, .05);
    const turbo = def.engine.turbo ? s.turbo : 0;
    this.turboOsc.frequency.setTargetAtTime(1200 + boost * 2400 + rpmNorm * 500, ctx.currentTime, .05);
    this.turboGain.gain.setTargetAtTime(turbo * (boost * .028 + rpmNorm * .003), ctx.currentTime, .06);
    const whine = def.engine.supercharger ? s.whine : 0;
    this.whineOsc.frequency.setTargetAtTime(1500 + rpmNorm * 3000 + throttle * 250, ctx.currentTime, .04);
    this.whineGain.gain.setTargetAtTime(whine * (throttle * .024 + rpmNorm * .006), ctx.currentTime, .05);
    this.windGain.gain.setTargetAtTime(clamp(speed / 95, 0, 1) * .035, ctx.currentTime, .1);
    this.windFilter.frequency.setTargetAtTime(700 + speed * 18, ctx.currentTime, .1);
    this.tireGain.gain.setTargetAtTime(clamp(state.slip || 0, 0, 1) * .075, ctx.currentTime, .05);
    this.tireFilter.frequency.setTargetAtTime(1200 + clamp(state.slip || 0, 0, 1) * 1000, ctx.currentTime, .05);
    this.nitroGain.gain.setTargetAtTime(state.nitro ? .045 : 0, ctx.currentTime, .07);

    if (this.prevThrottle > .48 && throttle < .14 && boost > .35 && this.bovCooldown <= 0) {
      this.playBov(boost);
      this.bovCooldown = .18;
    }
    if (gear !== this.prevGear && speed > 5) this.playShift(gear, speed);
    this.prevThrottle = throttle;
    this.prevBoost = boost;
    this.prevGear = gear;
    this.bovCooldown = Math.max(0, this.bovCooldown - .016);
  }

  setSiren(active, pan = 0, distance = 1, intensity = 1) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const gain = active ? clamp(1 - distance / 90, 0, 1) * .055 * intensity : 0;
    this.sirenGain.gain.setTargetAtTime(gain, now, .07);
    this.sirenPan.pan.setTargetAtTime(clamp(pan, -1, 1), now, .1);
    const t = performance.now() * .001;
    const phase = Math.floor(t / .36) % 2;
    this.sirenOsc.frequency.setTargetAtTime(phase ? 1060 : 690, now, .01);
    this.sirenSecond.frequency.setTargetAtTime(phase ? 1380 : 920, now, .01);
    this.sirenFilter.frequency.setTargetAtTime(phase ? 1200 : 800, now, .02);
  }

  setAmbientEngine(on, volume = .06) {
    if (!this.ready) return;
    // Reuse the engine bus at low volume when the car is parked in the menu.
    this.engineGain.gain.setTargetAtTime(on ? volume : 0, this.ctx.currentTime, .2);
  }

  playBov(strength = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(900, t + .22); f.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(.1 * strength, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .28);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + .3);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1700, t); o.frequency.exponentialRampToValueAtTime(3200, t + .07);
    const og = ctx.createGain(); og.gain.setValueAtTime(.001, t); og.gain.linearRampToValueAtTime(.035, t + .01); og.gain.exponentialRampToValueAtTime(.001, t + .16);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + .18);
  }

  playShift(gear = 2, speed = 20) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + .1);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + .12);
    if (speed > 22 && gear > 1) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(48, t + .1);
      const og = ctx.createGain(); og.gain.setValueAtTime(.12, t); og.gain.exponentialRampToValueAtTime(.001, t + .12);
      o.connect(og); og.connect(this.master); o.start(t); o.stop(t + .14);
    }
  }

  playCollision(intensity = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(160, t + .24);
    const g = ctx.createGain(); g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(.2 * intensity, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + .34);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + .36);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + .22);
    const og = ctx.createGain(); og.gain.setValueAtTime(.16 * intensity, t); og.gain.exponentialRampToValueAtTime(.001, t + .3);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + .32);
  }

  playBeep(freq = 660, duration = .12, vol = .12) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + duration);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + duration + .02);
  }

  playCountdown(n) {
    if (n > 0) this.playBeep(440 + (3 - n) * 90, .15, .11);
    else this.playBeep(920, .35, .15);
  }

  playRadio() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = .7;
    const g = ctx.createGain(); g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(.045, t + .03); g.gain.exponentialRampToValueAtTime(.001, t + .35);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + .38);
    this.playBeep(1180, .08, .04);
  }

  playPickup() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(.001, t + i * .06); g.gain.linearRampToValueAtTime(.055, t + i * .06 + .01); g.gain.exponentialRampToValueAtTime(.001, t + i * .06 + .18);
      o.connect(g); g.connect(this.master); o.start(t + i * .06); o.stop(t + i * .06 + .2);
    });
  }

  playFinish(win = true) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = win ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(.001, t + i * .12); g.gain.linearRampToValueAtTime(.09, t + i * .12 + .02); g.gain.exponentialRampToValueAtTime(.001, t + i * .12 + .5);
      o.connect(g); g.connect(this.master); o.start(t + i * .12); o.stop(t + i * .12 + .55);
    });
  }

  playBusted() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [220, 180, 140, 100].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(.001, t + i * .14); g.gain.linearRampToValueAtTime(.07, t + i * .14 + .02); g.gain.exponentialRampToValueAtTime(.001, t + i * .14 + .42);
      o.connect(g); g.connect(this.master); o.start(t + i * .14); o.stop(t + i * .14 + .45);
    });
  }

  stopAll() {
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, .1);
    this.tireGain.gain.setTargetAtTime(0, this.ctx.currentTime, .1);
    this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, .1);
    this.nitroGain.gain.setTargetAtTime(0, this.ctx.currentTime, .05);
    this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, .1);
  }
}
