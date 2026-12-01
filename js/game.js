import * as THREE from '../assets/three.module.min.js';
import {
  CARS, getCar, createCar, createPoliceCar, updateCarVisual, preloadCarModels
} from './cars.js';
import { createWorld, TRACK } from './world.js';
import { TrafficSystem } from './traffic.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import {
  clamp, damp, lerp, rand, pick, formatTime, ordinal, disposeObject, glowTexture
} from './utils.js';

const $ = id => document.getElementById(id);
// Northbound lanes (player's side of the boulevard) and southbound lanes.
const SAME_LANES = [1.25, 3.75, 6.25, 8.75];
const START_LANE = 3.75;
const FINISH = TRACK.finishZ;
const RACE_LENGTH = TRACK.length;

// Separating-axis test for two 2D oriented boxes. Each box is
// { x, z, yaw, hw, hl }: hw spans the right axis, hl the forward axis.
function obbOverlap(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const ac = Math.cos(a.yaw), as = Math.sin(a.yaw);
  const bc = Math.cos(b.yaw), bs = Math.sin(b.yaw);
  const axes = [
    [ac, -as], [-as, -ac],
    [bc, -bs], [-bs, -bc]
  ];
  for (let i = 0; i < 4; i++) {
    const nx = axes[i][0], nz = axes[i][1];
    const ra = a.hw * Math.abs(ac * nx - as * nz) + a.hl * Math.abs(-as * nx - ac * nz);
    const rb = b.hw * Math.abs(bc * nx - bs * nz) + b.hl * Math.abs(-bs * nx - bc * nz);
    if (Math.abs(dx * nx + dz * nz) > ra + rb) return false;
  }
  return true;
}

const isTouch = (() => {
  if (new URLSearchParams(location.search).has('touch')) return true;
  return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
})();
const isMobile = isTouch || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

const defaultSave = {
  selected: 0, best: null, cash: 12500, sound: true,
  quality: isMobile ? 'low' : 'high'
};

export class Game {
  constructor() {
    this.canvas = $('game-canvas');
    this.stage = $('stage');
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.world = null;
    this.traffic = null;
    this.effects = null;
    this.audio = new AudioEngine();
    this.state = 'boot';
    this.prevState = 'menu';
    this.time = 0;
    this.menuTime = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.countdownStage = -1;
    this.goTimer = 0;
    this.toastTimer = 0;
    this.flash = 0;
    this.shake = 0;
    this.cameraRoll = 0;
    this.finishOrder = [];
    this.resultTimer = 0;
    this.finalPosition = 1;
    this.topSpeed = 0;
    this.heat = 0;
    this.policeSpawned = false;
    this.bustedTimer = 0;
    this.trafficTimer = 0;
    this.skidTimer = 0;
    this.hudClock = 0;
    this.minimapClock = 0;
    this.driftScore = 0;
    this.driftHold = 0;
    this.driftMult = 1;
    this.activeDistrict = null;
    this.selectedIndex = 0;
    this.showroomCars = {};
    this.playerCar = null;
    this.playerDef = null;
    this.rivals = [];
    this.police = [];
    this.raceCars = [];
    this.player = null;
    this.keys = new Set();
    this.touchInput = { left: false, right: false, gas: false, brake: false, nitro: false, handbrake: false };
    this.hudCache = {};
    this.pixelScale = 1;
    this.perfAccum = 0;
    this.perfFrames = 0;
    this.perfClock = 0;
    this.quality = 'high';
    this.soundOn = true;
    this.dpr = 1;
    this.save = this.loadSave();
    this.selectedIndex = clamp(this.save.selected, 0, CARS.length - 1);
    this.playerDef = CARS[this.selectedIndex];
    this.quality = this.save.quality === 'low' ? 'low' : 'high';
    this.soundOn = this.save.sound !== false;
  }

  loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem('illegalracers_v1') || 'null');
      return { ...defaultSave, ...(s || {}) };
    } catch {
      return { ...defaultSave };
    }
  }

  writeSave() {
    this.save.selected = this.selectedIndex;
    this.save.sound = this.soundOn;
    this.save.quality = this.quality;
    try { localStorage.setItem('illegalracers_v1', JSON.stringify(this.save)); } catch {}
  }

  async init() {
    this.setLoading(6, 'INITIALIZING RENDERER');
    this.setupRenderer();
    await this.delay(30);
    this.setLoading(20, 'BUILDING VERDUGO CITY');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, .1, 680);
    this.world = createWorld(this.scene, this.quality);
    await this.delay(30);
    this.setLoading(48, 'WIRING TRAFFIC GRID');
    this.traffic = new TrafficSystem(this.scene, this.quality);
    this.traffic.setVisible(false);
    this.effects = new Effects(this.scene);
    await this.delay(30);
    this.setLoading(58, 'LOADING STREET MACHINES');
    await preloadCarModels((done, total) => {
      this.setLoading(58 + Math.round((done / total) * 10), `STREET MACHINE ${done} / ${total}`);
    });
    this.setLoading(68, 'TUNING FOUR MACHINES');
    this.buildCarCards();
    this.bindUI();
    this.createShowroom();
    this.setupMinimap();
    this.applyQuality();
    this.setLoading(86, 'CALIBRATING NITRO');
    this.audio.setCar(this.playerDef);
    this.audio.setEnabled(this.soundOn);
    this.audio.setMusicMode('menu');
    this.resize();
    this.setLoading(100, 'READY TO RUN');
    await this.delay(300);
    this.state = 'menu';
    $('loading').classList.add('done');
    setTimeout(() => $('loading')?.remove(), 900);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.loop());
    this.updateSoundButtons();
    this.updateQualityButtons();
    this.updateBestHud();
  }

  delay(ms) { return new Promise(r => setTimeout(r, ms)); }
  setLoading(pct, text) {
    const fill = $('loading-fill');
    const status = $('loading-status');
    if (fill) fill.style.width = pct + '%';
    if (status) status.textContent = text;
  }

  setupRenderer() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas, antialias: false, alpha: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    renderer.setClearColor(0x02040a, 1);
    renderer.shadowMap.enabled = false;
    this.renderer = renderer;
  }

  resize() {
    if (!this.renderer) return;
    const rect = this.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio();
    this.updateOrientation();
  }

  updateOrientation() {
    const portrait = window.innerHeight > window.innerWidth * 1.05;
    document.body.classList.toggle('portrait', portrait);
  }

  applyPixelRatio() {
    if (!this.renderer) return;
    const cap = this.quality === 'low' ? (isMobile ? .84 : .95) : (isMobile ? 1 : 1.3);
    const base = Math.min(window.devicePixelRatio || 1, cap);
    this.dpr = base * this.pixelScale;
    this.renderer.setPixelRatio(this.dpr);
  }

  setupMinimap() {
    this.minimap = $('minimap');
    this.minimapCtx = this.minimap?.getContext('2d');
  }

  buildCarCards() {
    const list = $('car-list');
    if (!list) return;
    list.innerHTML = '';
    CARS.forEach((car, i) => {
      const btn = document.createElement('button');
      btn.className = 'car-card' + (i === this.selectedIndex ? ' active' : '');
      btn.style.setProperty('--card-color', car.colorCss);
      btn.setAttribute('aria-pressed', i === this.selectedIndex ? 'true' : 'false');
      btn.innerHTML = `
        <span class="idx">0${i + 1}</span>
        <span class="class">${car.class}</span>
        <span class="make">${car.make}</span>
        <span class="model">${car.short}</span>
        <span class="hp">${car.hp} HP</span>
        <span class="swatch"></span>`;
      btn.addEventListener('click', () => this.selectCar(i));
      list.appendChild(btn);
    });
    this.updateCarPanel();
  }

  selectCar(index) {
    if (this.state !== 'menu') return;
    if (index === this.selectedIndex) return;
    this.selectedIndex = index;
    this.playerDef = CARS[index];
    this.save.selected = index;
    this.writeSave();
    this.audio.init();
    this.audio.setCar(this.playerDef);
    const showroomCar = this.showroomCars[this.playerDef.id] || this.createShowroomCar(this.playerDef);
    this.showroomCar = showroomCar;
    for (const [id, car] of Object.entries(this.showroomCars)) car.visible = id === this.playerDef.id;
    this.updateCarPanel();
    this.updateCarCards();
  }

  updateCarCards() {
    document.querySelectorAll('.car-card').forEach((el, i) => {
      el.classList.toggle('active', i === this.selectedIndex);
      el.setAttribute('aria-pressed', i === this.selectedIndex ? 'true' : 'false');
    });
  }

  updateCarPanel() {
    const c = this.playerDef;
    $('car-manufacturer').textContent = c.make;
    $('car-name').textContent = c.name;
    $('car-subtitle').textContent = c.subtitle;
    $('car-drive').textContent = c.drive;
    $('car-hp').textContent = `${c.hp} HP`;
    $('car-count').textContent = `0${this.selectedIndex + 1} / 04`;
    const specs = [
      ['ACCEL', c.stats.accel / 10],
      ['TOP SPEED', c.stats.topSpeed / 340],
      ['GRIP', c.stats.grip / 10],
      ['DRIFT', c.stats.drift / 11]
    ];
    $('car-specs').innerHTML = specs.map(([label, v]) =>
      `<div class="spec"><label>${label}</label><div class="bar"><i style="width:${Math.round(clamp(v, .15, 1) * 100)}%"></i></div></div>`
    ).join('');
    if (this.state === 'menu') this.audio.setCar(c);
  }

  createShowroom() {
    const car = this.createShowroomCar(this.playerDef);
    this.showroomCar = car;
  }

  createShowroomCar(def) {
    const car = createCar(def);
    car.position.set(START_LANE, 0, 0);
    car.rotation.y = Math.PI;
    car.userData.showroom = true;
    this.scene.add(car);
    if (this.showroomCar) this.showroomCar.visible = false;
    this.showroomCars[def.id] = car;
    this.showroomCar = car;
    return car;
  }

  bindUI() {
    $('start-race').addEventListener('click', () => this.startRace());
    $('sound-btn').addEventListener('click', () => this.toggleSound());
    $('quality-btn').addEventListener('click', () => this.toggleQuality());
    $('credits-btn').addEventListener('click', () => $('credits-screen').classList.remove('hidden'));
    $('credits-close').addEventListener('click', () => $('credits-screen').classList.add('hidden'));
    $('pause-btn').addEventListener('click', () => this.togglePause());
    $('resume-btn').addEventListener('click', () => this.togglePause());
    $('restart-btn').addEventListener('click', () => { this.hidePause(); this.startRace(); });
    $('quit-btn').addEventListener('click', () => { this.hidePause(); this.quitToGarage(); });
    $('again-btn').addEventListener('click', () => { $('result-screen').classList.add('hidden'); this.startRace(); });
    $('garage-btn').addEventListener('click', () => { $('result-screen').classList.add('hidden'); this.quitToGarage(); });
    $('pause-sound-btn').addEventListener('click', () => this.toggleSound());
    $('pause-quality-btn').addEventListener('click', () => this.toggleQuality());

    document.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'KeyP' || e.code === 'Escape') this.togglePause();
      if (e.code === 'KeyR' && (this.state === 'racing' || this.state === 'countdown')) this.startRace();
      if (e.code === 'Enter' && this.state === 'menu') this.startRace();
      if (e.code === 'KeyM') this.toggleSound();
    });
    document.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseTouch(); });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'racing' || this.state === 'countdown')) this.togglePause();
    });
    document.addEventListener('pointerdown', () => {
      this.audio.init();
      if (this.soundOn) this.audio.setEnabled(true);
    }, { once: true });

    if (isTouch) document.body.classList.add('touch');
    const touchButtons = document.querySelectorAll('[data-control]');
    touchButtons.forEach(btn => {
      const control = btn.dataset.control;
      const press = e => {
        e.preventDefault();
        this.touchInput[control] = true;
        btn.classList.add('pressed');
        try { btn.setPointerCapture(e.pointerId); } catch {}
      };
      const release = e => {
        this.touchInput[control] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('contextmenu', e => e.preventDefault());
    });
    document.addEventListener('contextmenu', e => e.preventDefault());
  }

  releaseTouch() {
    for (const k of Object.keys(this.touchInput)) this.touchInput[k] = false;
    document.querySelectorAll('.touch-btn.pressed').forEach(b => b.classList.remove('pressed'));
  }

  toggleSound() {
    this.soundOn = !this.soundOn;
    this.audio.init();
    this.audio.setEnabled(this.soundOn);
    if (this.soundOn) this.audio.setMusicMode(this.state === 'racing' || this.state === 'countdown' ? 'race' : 'menu');
    this.updateSoundButtons();
    this.writeSave();
  }

  updateSoundButtons() {
    const b = $('sound-btn');
    if (b) {
      b.classList.toggle('muted', !this.soundOn);
      b.setAttribute('aria-label', this.soundOn ? 'Mute sound' : 'Enable sound');
    }
    const p = $('pause-sound-btn');
    if (p) p.textContent = `SOUND: ${this.soundOn ? 'ON' : 'OFF'}`;
  }

  toggleQuality() {
    this.quality = this.quality === 'high' ? 'low' : 'high';
    this.pixelScale = 1;
    this.applyQuality();
    this.writeSave();
    this.updateQualityButtons();
  }

  updateQualityButtons() {
    const b = $('quality-btn');
    if (b) b.textContent = this.quality === 'high' ? 'HQ' : 'LQ';
    const p = $('pause-quality-btn');
    if (p) p.textContent = `GRAPHICS: ${this.quality === 'high' ? 'HIGH' : 'LOW'}`;
  }

  applyQuality() {
    if (!this.renderer) return;
    this.applyPixelRatio();
  }

  getInput() {
    const k = this.keys;
    const touch = this.touchInput;
    const nitro = k.has('ShiftLeft') || k.has('ShiftRight') || touch.nitro;
    // Nitro doubles as throttle so a thumb (or Shift key) can boost without
    // holding the gas control at the same time.
    const gas = k.has('KeyW') || k.has('ArrowUp') || touch.gas || nitro;
    const brake = k.has('KeyS') || k.has('ArrowDown') || touch.brake;
    const left = k.has('KeyA') || k.has('ArrowLeft') || touch.left;
    const right = k.has('KeyD') || k.has('ArrowRight') || touch.right;
    const handbrake = k.has('Space') || touch.handbrake;
    return { gas, brake, steer: (left ? 1 : 0) - (right ? 1 : 0), nitro, handbrake };
  }

  makePlayer() {
    return {
      x: START_LANE, z: 0, yaw: 0, vLong: 0, vLat: 0, speed: 0,
      steer: 0, gear: 1, rpm: 900, boost: 0, nitro: 100, nitroActive: false,
      drifting: false, driftAngle: 0, wheelSpin: 0, hitCooldown: 0, offroad: 0,
      topSpeed: 0, damage: 0
    };
  }

  startRace() {
    this.audio.init();
    this.audio.setEnabled(this.soundOn);
    this.audio.setCar(this.playerDef);
    this.audio.setMusicMode('race');
    this.audio.playRadio();
    this.hidePause();
    $('credits-screen').classList.add('hidden');
    $('result-screen').classList.add('hidden');
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('countdown').classList.remove('hidden');
    $('countdown-text').classList.remove('go');
    if (isTouch) $('touch-controls').classList.remove('hidden');
    this.clearRace();
    this.countdown = 3.9;
    this.countdownStage = -1;
    this.goTimer = 0;
    this.raceTime = 0;
    this.topSpeed = 0;
    this.driftScore = 0;
    this.driftMult = 1;
    this.finishOrder = [];
    this.heat = 2;
    this.policeSpawned = false;
    this.bustedTimer = 0;
    this.resultTimer = 0;
    this.finalPosition = 1;
    this.player = this.makePlayer();
    this.activeDistrict = this.world.getDistrict(this.player.z);
    this.world.resetPickups();
    this.world.setStartLights(-1);
    this.effects.reset();
    this.traffic.setVisible(true);
    this.traffic.reset(0);
    this.buildRaceCars();
    this.state = 'countdown';
    this.updateHeatHud(true);
    this.updateBestHud();
    this.camera.position.set(START_LANE, 2.3, 7.0);
    this.camera.lookAt(START_LANE, .8, -8);
  }

  clearRace() {
    for (const car of this.raceCars) {
      if (car && car.parent) car.parent.remove(car);
      if (car) disposeObject(car);
    }
    this.raceCars = [];
    for (const p of this.police) {
      if (p.car?.parent) p.car.parent.remove(p.car);
      if (p.car) disposeObject(p.car);
    }
    this.police = [];
    if (this.policeLight) {
      this.policeLight.intensity = 0;
      this.scene.remove(this.policeLight);
      this.policeLight = null;
    }
    this.rivals = [];
    this.playerCar = null;
    this.effects.updateNitro(false);
    this.effects.nitro = null;
    for (const id of Object.keys(this.showroomCars)) this.showroomCars[id].visible = false;
  }

  buildRaceCars() {
    this.playerDef = CARS[this.selectedIndex];
    $('hud-car-make').textContent = this.playerDef.make;
    $('hud-car-name').textContent = this.playerDef.short;
    this.playerCar = createCar(this.playerDef);
    this.playerCar.position.set(this.player.x, 0, this.player.z);
    this.scene.add(this.playerCar);
    this.addHeadlight(this.playerCar);
    this.effects.attachNitroFlames(this.playerCar);
    this.raceCars.push(this.playerCar);

    const others = CARS.filter(c => c.id !== this.playerDef.id);
    const rivalLanes = SAME_LANES.filter(x => x !== START_LANE);
    this.rivals = others.map((def, i) => {
      const car = createCar(def);
      const x = rivalLanes[i];
      car.position.set(x, 0, 0);
      this.scene.add(car);
      this.raceCars.push(car);
      return {
        id: def.id, def, car, x, z: 0, yaw: 0, speed: 0, lane: SAME_LANES.indexOf(x),
        targetLane: SAME_LANES.indexOf(x), laneTimer: rand(1, 3), launchDelay: .08 + i * .07 + Math.random() * .16,
        finished: false, finishTime: null, wheelSpin: 0, avoidTimer: 0
      };
    });
    this.playerCar.userData.spot.visible = true;
  }

  addHeadlight(car) {
    const length = car.userData.length || 4.5;
    const spot = new THREE.SpotLight(0xffe8bb, 155, 94, .56, .66, 1.2);
    spot.position.set(0, .86, -length / 2 + .1);
    const target = new THREE.Object3D();
    target.position.set(0, .1, -28);
    car.add(target);
    spot.target = target;
    car.add(spot);
    car.userData.spot = spot;
  }

  togglePause() {
    if (this.state === 'paused') {
      this.state = this.prevState;
      this.hidePause();
      if (this.state === 'racing' || this.state === 'countdown') {
        if (isTouch) $('touch-controls').classList.remove('hidden');
        this.audio.setMusicMode('race');
      }
      return;
    }
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.releaseTouch();
    $('pause-screen').classList.remove('hidden');
    $('touch-controls').classList.add('hidden');
    this.audio.stopAll();
    this.audio.setMusicMode('menu');
    this.audio.setSiren(false);
  }

  hidePause() {
    $('pause-screen').classList.add('hidden');
  }

  quitToGarage() {
    this.state = 'menu';
    this.clearRace();
    this.traffic.setVisible(false);
    this.effects.reset();
    this.world.resetPickups();
    this.world.setStartLights(-1);
    $('hud').classList.add('hidden');
    $('touch-controls').classList.add('hidden');
    $('countdown').classList.add('hidden');
    $('result-screen').classList.add('hidden');
    $('pause-screen').classList.add('hidden');
    $('credits-screen').classList.add('hidden');
    $('menu').classList.remove('hidden');
    this.showroomCar = this.showroomCars[this.playerDef.id];
    if (!this.showroomCar) this.showroomCar = this.createShowroomCar(this.playerDef);
    for (const id of Object.keys(this.showroomCars)) this.showroomCars[id].visible = id === this.playerDef.id;
    this.audio.setMusicMode('menu');
    this.audio.setSiren(false);
    this.audio.setCar(this.playerDef);
    this.menuTime = 0;
    this.updateCarPanel();
  }

  updateMenu(dt) {
    this.menuTime += dt;
    const t = this.menuTime;
    const car = this.showroomCar;
    if (car) {
      car.position.set(START_LANE, 0, 0);
      car.rotation.y = Math.PI + Math.sin(t * .23) * .035;
      updateCarVisual(car, dt, { speed: 0, wheelSpin: 0, steer: 0, roll: 0, pitch: 0, brake: false, underglow: .26 + Math.sin(t * 1.6) * .04 });
      if (car.userData.spot) car.userData.spot.visible = false;
    }
    const cx = START_LANE + 5.1 + Math.sin(t * .19) * .42;
    const cy = 2.55 + Math.sin(t * .33) * .09;
    const cz = 7.7 + Math.cos(t * .19) * .35;
    this.camera.position.set(cx, cy, cz);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(START_LANE - .2, .72, -.1);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.audio.updateEngine({ rpm: 920 + Math.sin(t * 1.7) * 22, throttle: .035, boost: 0, speed: 0, gear: 1, slip: 0, nitro: false });
  }

  updateCountdown(dt) {
    this.countdown -= dt;
    const t = Math.max(0, this.countdown);
    let stage = t > 2.9 ? 1 : t > 1.9 ? 2 : t > .9 ? 3 : 4;
    if (stage !== this.countdownStage) {
      this.countdownStage = stage;
      this.world.setStartLights(stage);
      const text = stage === 4 ? 'GO' : String(4 - stage);
      const el = $('countdown-text');
      el.textContent = text;
      el.classList.toggle('go', stage === 4);
      $('countdown-sub').textContent = stage === 4 ? 'HOLD THE LINE' : 'HOLD GAS TO LAUNCH';
      this.audio.playCountdown(stage === 4 ? 0 : 4 - stage);
      if (stage === 4) {
        this.state = 'racing';
        this.raceTime = 0;
        this.goTimer = .82;
        this.showToast('GO // HOLD THE LINE', '', 1.4);
      }
    }
    const input = this.getInput();
    const rev = input.gas ? 1 : .08;
    this.audio.updateEngine({ rpm: 900 + rev * 5200, throttle: rev, boost: 0, speed: 0, gear: 1, slip: 0, nitro: false });
    this.updateChaseCamera(dt, true);
    this.updatePlayerVisual(dt, input, true);
    this.updateHud(dt);
  }

  updateRace(dt) {
    const input = this.getInput();
    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) $('countdown').classList.add('hidden');
    }
    this.raceTime += dt;
    this.updatePlayer(dt, input);
    this.updateRivals(dt);
    this.traffic.update(dt, this.player.z, this.player.x);
    this.updatePolice(dt);
    this.updatePickups();
    this.checkCollisions();
    this.updateChaseCamera(dt, false);
    this.updateHud(dt);
    const district = this.world.getDistrict(this.player.z);
    if (district !== this.activeDistrict) {
      this.activeDistrict = district;
      if (this.raceTime > 1.4) this.showToast('DISTRICT // ' + district.name, '', 1.7);
    }
    this.effects.update(dt);
    if (this.player.z <= FINISH && this.state === 'racing') this.finishRace();
  }

  updatePlayer(dt, input) {
    const p = this.player;
    const def = this.playerDef;
    const stats = def.stats;
    const maxBase = stats.topSpeed / 3.6;
    const throttle = input.gas ? 1 : 0;
    const brake = input.brake ? 1 : 0;
    const nitroWanted = input.nitro && p.nitro > 0 && p.vLong > 3;
    p.steer = damp(p.steer, input.steer, input.steer === 0 ? 11 : 15, dt);
    p.hitCooldown = Math.max(0, p.hitCooldown - dt);

    // Nitro tank
    if (nitroWanted) {
      p.nitro = Math.max(0, p.nitro - 31 * dt);
      p.nitroActive = p.nitro > 0;
    } else {
      p.nitro = Math.min(100, p.nitro + 4.2 * dt);
      p.nitroActive = false;
    }

    const speedRatio = clamp(p.vLong / maxBase, 0, 1.15);
    const gearCount = def.engine.gears;
    let gear = clamp(Math.floor(speedRatio * gearCount * 1.04) + 1, 1, gearCount);
    if (p.vLong < 1.4) gear = 1;
    p.gear = gear;
    const low = (gear - 1) / gearCount;
    const high = gear / gearCount;
    let targetRpm = 900 + clamp((speedRatio - low) / Math.max(high - low, .001), 0, 1) * (def.engine.redline - 900);
    if (p.vLong < 1.5) targetRpm = 900 + throttle * 5200;
    p.rpm = damp(p.rpm, targetRpm, 7.5, dt);

    const rpmNorm = clamp(p.rpm / def.engine.redline, 0, 1);
    let targetBoost = 0;
    if (def.engine.turbo) targetBoost = throttle * clamp((rpmNorm - .12) / .52, 0, 1);
    if (def.engine.supercharger) targetBoost = throttle * clamp(.35 + rpmNorm * .65, 0, 1);
    p.boost = damp(p.boost, targetBoost, def.engine.supercharger ? 7 : 3.4, dt);

    const maxSpeed = maxBase * (p.nitroActive ? 1.14 : 1);
    const accel = stats.accel * (0.55 + 0.45 * (1 - clamp(speedRatio, 0, 1))) * (1 + p.boost * .12);
    if (throttle) p.vLong += accel * dt;
    if (p.nitroActive) p.vLong += 10.5 * dt;
    if (brake) {
      if (p.vLong > 0) p.vLong -= stats.brake * 2.2 * dt;
      else p.vLong = Math.max(-5, p.vLong - 3 * dt);
    }
    if (input.handbrake && p.vLong > .8) p.vLong -= 4.6 * dt;
    if (!throttle && !brake) p.vLong = Math.max(0, p.vLong - 1.35 * dt);
    const drag = (.0011 * p.vLong * p.vLong + .3) * Math.sign(p.vLong);
    p.vLong -= drag * dt;
    p.vLong = clamp(p.vLong, -5, maxSpeed);

    const speedAbs = Math.abs(p.vLong);
    const sn = clamp(speedAbs / maxBase, 0, 1);
    const authority = (0.32 + 0.68 * clamp(speedAbs / 18, 0, 1)) * (1 - 0.43 * sn);
    const yawRate = p.steer * authority * (input.handbrake ? 1.78 : 1.08) * (p.vLong < -0.3 ? -1 : 1);
    p.yaw += yawRate * dt;
    p.vLat += p.vLong * yawRate * dt * (input.handbrake ? 1.4 : .92);
    const grip = (stats.grip / 10) * (input.handbrake ? 2.1 : 8.3) + 1.4;
    p.vLat *= Math.exp(-grip * dt);
    p.vLat = clamp(p.vLat, -19, 19);

    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    p.x += (fx * p.vLong + rx * p.vLat) * dt;
    p.z += (fz * p.vLong + rz * p.vLat) * dt;
    p.speed = p.vLong;
    p.driftAngle = Math.atan2(p.vLat, Math.max(Math.abs(p.vLong), 1));
    p.drifting = speedAbs > 11 && (Math.abs(p.vLat) > 2.3 || (input.handbrake && speedAbs > 14));
    if (p.drifting) {
      this.driftHold = .9;
      this.driftMult = 1 + clamp(speedAbs / 75, 0, 1) * 1.5;
      this.driftScore += Math.abs(p.vLat) * dt * 9 * this.driftMult;
    } else {
      this.driftHold = Math.max(0, this.driftHold - dt);
    }

    // road edge / barriers
    const maxX = 9.86;
    if (Math.abs(p.x) > maxX) {
      p.x = Math.sign(p.x) * maxX;
      if (p.hitCooldown <= 0) {
        p.vLong *= .55;
        p.vLat *= -.45;
        this.shake = Math.max(this.shake, 1.1);
        this.flash = Math.max(this.flash, .18);
        this.audio.playCollision(1.15);
        this.effects.spawnSparks(p.x, .65, p.z, 20, [1, .55, .12], 7);
        this.player.hitCooldown = .5;
      }
    }
    p.topSpeed = Math.max(p.topSpeed, Math.abs(p.vLong) * 3.6);
    this.topSpeed = p.topSpeed;

    // Visuals
    this.updatePlayerVisual(dt, input, false);
    this.effects.updateNitro(p.nitroActive, p.nitroActive ? 1.15 : 0);
    if (p.nitroActive && Math.random() < .5) {
      const rear = p.z + Math.cos(p.yaw) * 2.4;
      this.effects.spawnSparks(p.x + Math.sin(p.yaw) * 2.4, .38, rear, 1, [0.45, .85, 1], 1.4);
    }
    if (p.drifting) {
      this.skidTimer -= dt;
      if (this.skidTimer <= 0) {
        this.skidTimer = .045;
        const rearX = p.x + Math.sin(p.yaw) * 1.25;
        const rearZ = p.z + Math.cos(p.yaw) * 1.25;
        this.effects.addSkid(rearX, rearZ, p.yaw, 1);
        this.effects.spawnSparks(rearX, .1, rearZ, 1, [.55, .55, .6], 1.2);
      }
    }
    this.audio.updateEngine({
      rpm: p.rpm, throttle, boost: p.boost, speed: speedAbs, gear: p.gear,
      slip: p.drifting ? clamp(Math.abs(p.vLat) / 10, .3, 1) : (input.handbrake ? .3 : 0),
      nitro: p.nitroActive
    });
  }

  updatePlayerVisual(dt, input, parked = false) {
    const p = this.player;
    if (!this.playerCar || !p) return;
    this.playerCar.position.set(p.x, 0, p.z);
    this.playerCar.rotation.y = p.yaw;
    p.wheelSpin += (p.vLong * dt) / (this.playerDef.style.wheelRadius || .38);
    const speedNorm = clamp(Math.abs(p.vLong) / (this.playerDef.stats.topSpeed / 3.6), 0, 1);
    const roll = clamp(-p.steer * .035 * speedNorm + p.vLat * .0022, -.07, .07);
    const pitch = clamp(-(input.gas ? 1 : 0) * .009 + (input.brake ? .012 : 0) + (p.nitroActive ? -.012 : 0), -.03, .03);
    updateCarVisual(this.playerCar, dt, {
      speed: p.vLong, wheelSpin: p.wheelSpin, steer: p.steer, roll, pitch,
      bob: Math.sin(this.time * 14) * speedNorm * .006, brake: !!input.brake,
      underglow: .27 + (p.nitroActive ? .35 : 0)
    });
  }

  updateRivals(dt) {
    const player = this.player;
    const pz = player.z;
    for (const r of this.rivals) {
      if (r.finished) {
        updateCarVisual(r.car, dt, { speed: 0, wheelSpin: r.wheelSpin, steer: 0, brake: true, underglow: .2 });
        continue;
      }
      if (this.raceTime < r.launchDelay) continue;
      r.laneTimer -= dt;
      if (r.laneTimer <= 0) {
        r.laneTimer = rand(2.2, 4.2);
        let best = r.lane;
        let bestGap = -1;
        for (const l of [r.lane - 1, r.lane, r.lane + 1]) {
          if (l < 0 || l >= SAME_LANES.length) continue;
          let gap = 999;
          for (const t of this.traffic.cars) {
            if (t.dir !== 1) continue;
            const dx = Math.abs(t.x - SAME_LANES[l]);
            const ahead = r.z - t.z;
            if (dx < 1.8 && ahead > 0 && ahead < 75) gap = Math.min(gap, ahead);
          }
          if (gap > bestGap) { bestGap = gap; best = l; }
        }
        r.targetLane = best;
      }
      const targetX = SAME_LANES[r.targetLane];
      r.x = damp(r.x, targetX, 2.1, dt);
      r.yaw = damp(r.yaw, -clamp((targetX - r.x) * .12, -.15, .15), 6, dt);
      const top = r.def.stats.topSpeed / 3.6 * .875;
      let target = top;
      const diff = player.z - r.z;
      if (diff < -55) target += 5.5;
      else if (diff > 95) target -= 6.5;
      const accel = r.def.stats.accel * 1.02;
      r.speed += (accel * (1 - clamp(r.speed / Math.max(target, 1), 0, 1))) * dt;
      if (r.speed > target) r.speed -= 6 * dt;
      r.speed = clamp(r.speed, 0, top + 10);
      r.z -= r.speed * dt;
      r.wheelSpin += r.speed * dt / (r.def.style.wheelRadius || .38);
      r.car.position.set(r.x, 0, r.z);
      r.car.rotation.y = r.yaw;
      updateCarVisual(r.car, dt, {
        speed: r.speed, wheelSpin: r.wheelSpin, steer: clamp(-r.yaw * 3, -.4, .4),
        roll: clamp(-r.yaw * .4, -.04, .04), brake: false, underglow: .2
      });
      if (r.z <= FINISH) {
        r.finished = true;
        r.finishTime = this.raceTime;
        this.finishOrder.push(r.id);
      }
    }
  }

  updatePickups() {
    const p = this.player;
    for (const item of this.world.pickups) {
      if (!item.userData.active) continue;
      const dx = p.x - item.position.x;
      const dz = p.z - item.position.z;
      if (dx * dx + dz * dz < 7) {
        item.userData.active = false;
        item.visible = false;
        p.nitro = Math.min(100, p.nitro + 38);
        this.audio.playPickup();
        this.effects.spawnSparks(item.position.x, 1.1, item.position.z, 20, [.35, .9, 1], 4);
        this.showToast('N2O CANISTER // +38', '', 1.2);
      }
    }
  }

  checkCollisions() {
    const p = this.player;
    if (p.hitCooldown > 0) return;
    const style = this.playerDef?.style || { width: 1.86, length: 4.58 };
    // Oriented body boxes so contact matches the car at any drift angle.
    // A small inset keeps mirror-to-mirror grazes forgiving.
    const playerBox = {
      x: p.x, z: p.z, yaw: p.yaw,
      hw: style.width * .48, hl: style.length * .48
    };
    // construction / collision areas
    for (const o of this.world.obstacles) {
      const box = { x: o.x, z: o.z, yaw: 0, hw: o.w / 2, hl: o.l / 2 };
      if (obbOverlap(playerBox, box)) {
        const side = Math.sign(p.x - o.x) || 1;
        p.z += 1.4;
        p.x += side * .5;
        p.vLong *= .48;
        p.vLat += side * 2.2;
        p.hitCooldown = .55;
        this.shake = Math.max(this.shake, 1.35);
        this.flash = Math.max(this.flash, .22);
        this.audio.playCollision(1.2);
        this.effects.spawnSparks(p.x, .55, p.z + 1.2, 24, [1, .45, .08], 7);
        this.showToast('COLLISION AREA // EASE OFF', 'warn', 1.4);
        return;
      }
    }
    // traffic
    const reach = playerBox.hl + 2.6;
    for (const t of this.traffic.cars) {
      if (!t) continue;
      // Cheap broad phase before the separating-axis test.
      if (Math.abs(p.x - t.x) > 3.4 || Math.abs(p.z - t.z) > reach) continue;
      const box = { x: t.x, z: t.z, yaw: t.dir === -1 ? Math.PI : 0, hw: .88, hl: 2.0 };
      if (obbOverlap(playerBox, box)) {
        const side = Math.sign(p.x - t.x) || 1;
        p.x += side * .55;
        p.vLong *= t.dir === -1 ? .34 : .6;
        p.vLat += side * 3.2;
        p.hitCooldown = .45;
        this.traffic.hit(t, side);
        this.shake = Math.max(this.shake, 1.15);
        this.flash = Math.max(this.flash, .2);
        this.audio.playCollision(t.dir === -1 ? 1.5 : .95);
        this.effects.spawnSparks((p.x + t.x) / 2, .62, (p.z + t.z) / 2, 20, [1, .4, .06], 6);
        this.showToast(t.dir === -1 ? 'HEAD-ON TRAFFIC' : 'TRAFFIC COLLISION', 'danger', 1.3);
        return;
      }
    }
    // rivals
    for (const r of this.rivals) {
      if (r.finished) continue;
      const rs = r.def.style;
      const box = { x: r.x, z: r.z, yaw: r.yaw, hw: rs.width * .48, hl: rs.length * .48 };
      if (obbOverlap(playerBox, box)) {
        const side = Math.sign(p.x - r.x) || 1;
        p.x += side * .45;
        r.x -= side * .35;
        p.vLong *= .8;
        r.speed *= .78;
        p.vLat += side * 1.6;
        p.hitCooldown = .42;
        this.shake = Math.max(this.shake, .8);
        this.audio.playCollision(.8);
        this.effects.spawnSparks((p.x + r.x) / 2, .6, (p.z + r.z) / 2, 12, [1, .65, .2], 4);
        return;
      }
    }
    // police
    for (const cop of this.police) {
      const box = { x: cop.x, z: cop.z, yaw: cop.yaw, hw: .92, hl: 2.15 };
      if (obbOverlap(playerBox, box)) {
        const side = Math.sign(p.x - cop.x) || 1;
        p.x += side * .6;
        p.vLat += side * 2.8;
        p.vLong *= .87;
        p.hitCooldown = .5;
        this.heat = Math.min(5, this.heat + .45);
        this.shake = Math.max(this.shake, 1.05);
        this.flash = Math.max(this.flash, .15);
        this.audio.playCollision(1.2);
        this.effects.spawnSparks((p.x + cop.x) / 2, .65, (p.z + cop.z) / 2, 18, [1, .25, .2], 5);
        this.updateHeatHud(true);
        return;
      }
    }
  }

  spawnPolice() {
    this.policeSpawned = true;
    this.heat = Math.max(this.heat, 2);
    this.updateHeatHud(true);
    const defs = [
      { side: 1, zOffset: -8, x: this.player.x + 6, z: this.player.z - 36 },
      { side: -1, zOffset: 2.5, x: this.player.x - 6, z: this.player.z + 34 }
    ];
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      const car = createPoliceCar();
      car.position.set(d.x, 0, d.z);
      this.scene.add(car);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({
        map: glowTexture(), color: 0xff1838, transparent: true, opacity: .4,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = .045;
      car.add(pool);
      this.police.push({
        car, x: d.x, z: d.z, side: d.side, zOffset: d.zOffset, speed: this.player.vLong,
        phase: Math.random() * Math.PI * 2, pool, red: true, wheelSpin: 0
      });
    }
    this.policeLight = new THREE.PointLight(0xff1838, 0, 34, 2);
    this.policeLight.position.set(this.player.x, 2.2, this.player.z);
    this.scene.add(this.policeLight);
    this.audio.playRadio();
    this.audio.setMusicMode('race');
    this.showToast('LAPD PURSUIT // HEAT LEVEL 2', 'danger', 3.0);
    this.updateHeatHud(true);
  }

  updatePolice(dt) {
    if (!this.policeSpawned && this.raceTime > 8.2 && this.state === 'racing') this.spawnPolice();
    if (!this.police.length) return;
    const p = this.player;
    let nearest = null, nearestDist = Infinity;
    for (const cop of this.police) {
      const desiredX = clamp(p.x + cop.side * 3.55, -9.2, 9.2);
      const desiredZ = p.z + cop.zOffset;
      cop.x = damp(cop.x, desiredX, 2.1, dt);
      const oldZ = cop.z;
      cop.z = damp(cop.z, desiredZ, 2.35, dt);
      cop.speed = Math.abs((cop.z - oldZ) / Math.max(dt, .001));
      cop.yaw = -clamp((desiredX - cop.x) * .1, -.12, .12);
      cop.car.position.set(cop.x, 0, cop.z);
      cop.car.rotation.y = cop.yaw;
      cop.wheelSpin += cop.speed * dt / .39;
      updateCarVisual(cop.car, dt, { speed: cop.speed, wheelSpin: cop.wheelSpin, steer: clamp(-cop.yaw * 3, -.35, .35), brake: false, underglow: .2 });
      cop.phase += dt * 9.5;
      const red = Math.sin(cop.phase) > 0;
      cop.red = red;
      const u = cop.car.userData;
      u.redBar.visible = red;
      u.blueBar.visible = !red;
      u.redGlow.material.opacity = red ? .95 : 0;
      u.blueGlow.material.opacity = red ? 0 : .95;
      cop.pool.material.color.setHex(red ? 0xff1838 : 0x2f6dff);
      cop.pool.material.opacity = .3 + Math.sin(cop.phase * 2) * .12;
      const dx = p.x - cop.x, dz = p.z - cop.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) { nearest = cop; nearestDist = dist; }
    }
    if (nearest) {
      this.policeLight.position.set(nearest.x, 2.15, nearest.z);
      this.policeLight.color.setHex(nearest.red ? 0xff1838 : 0x2f6dff);
      this.policeLight.intensity = 95 + Math.sin(this.time * 18) * 25;
    }
    const near = nearest ? nearestDist : 999;
    const pan = nearest ? clamp((nearest.x - p.x) / 12, -1, 1) : 0;
    this.audio.setSiren(nearestDist < 90, pan, near, 1);
    const sirenEl = $('fx-siren');
    if (sirenEl) sirenEl.style.opacity = near < 70 ? String(clamp(1 - near / 80, 0, .5) * (0.55 + Math.sin(this.time * 16) * .25)) : '0';

    if (near < 7.5 && Math.abs(p.vLong) < 7.5) {
      this.bustedTimer += dt;
      $('police-status').textContent = this.bustedTimer > 1 ? 'PULL OVER // BUSTED IN ' + Math.ceil(2.6 - this.bustedTimer) : 'PULL OVER';
      $('police-status').classList.add('hot');
    } else {
      this.bustedTimer = Math.max(0, this.bustedTimer - dt * .6);
      $('police-status').textContent = near < 80 ? 'LAPD PURSUIT' : 'EVADING';
      $('police-status').classList.toggle('hot', near < 30);
    }
    if (this.bustedTimer > 2.6 && this.state === 'racing') this.busted();
  }

  busted() {
    this.state = 'busted';
    this.releaseTouch();
    $('touch-controls').classList.add('hidden');
    this.audio.playBusted();
    this.audio.setSiren(false);
    this.audio.setMusicMode('menu');
    this.audio.stopAll();
    this.showToast('PURSUIT ENDED', 'danger', 2);
    this.resultTimer = 1.2;
    this.finalPosition = 4;
    this.finishOrder.push('player');
    setTimeout(() => {
      if (this.state !== 'busted') return;
      this.showResult('BUSTED', 'The LAPD shut down Verdugo Boulevard.', 0, false);
    }, 1200);
  }

  finishRace() {
    if (this.state !== 'racing') return;
    this.state = 'finished';
    this.releaseTouch();
    $('touch-controls').classList.add('hidden');
    this.finishOrder.push('player');
    this.finalPosition = this.finishOrder.indexOf('player') + 1;
    const win = this.finalPosition === 1;
    this.audio.playFinish(win);
    this.audio.setMusicMode('menu');
    this.audio.setSiren(false);
    this.audio.stopAll();
    const payout = [5000, 2600, 1300, 700][this.finalPosition - 1] || 500;
    this.save.cash = (this.save.cash || 0) + payout;
    const time = this.raceTime;
    if (!this.save.best || time < this.save.best) this.save.best = time;
    this.writeSave();
    this.updateBestHud();
    this.showToast(win ? 'FINISH // YOU OWN THE BOULEVARD' : `FINISH // ${ordinal(this.finalPosition)} PLACE`, win ? '' : 'warn', 2.6);
    setTimeout(() => {
      if (this.state !== 'finished') return;
      this.showResult(win ? '1ST PLACE' : `${ordinal(this.finalPosition)} PLACE`, win ? 'You own Verdugo Boulevard.' : 'The boulevard remembers every loss.', payout, win);
    }, 1250);
  }

  showResult(title, subtitle, payout, win) {
    $('result-title').textContent = title;
    $('result-title').classList.toggle('busted', title === 'BUSTED');
    $('result-kicker').textContent = title === 'BUSTED' ? 'PURSUIT COMPLETE' : 'EVENT COMPLETE';
    $('result-subtitle').textContent = subtitle;
    $('result-time').textContent = title === 'BUSTED' ? '--:--.--' : formatTime(this.raceTime);
    $('result-speed').textContent = `${Math.round(this.topSpeed)} KM/H`;
    $('result-cash').textContent = `$${payout.toLocaleString()}`;
    $('result-best').textContent = formatTime(this.save.best);
    $('result-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  updateChaseCamera(dt, parked = false) {
    const p = this.player;
    if (!p) return;
    const speed = Math.abs(p.vLong);
    const max = this.playerDef.stats.topSpeed / 3.6;
    const sn = clamp(speed / max, 0, 1);
    const nitro = p.nitroActive ? 1 : 0;
    const yaw = p.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const dist = 4.65 + sn * .8 + nitro * .3 + (parked ? 1.05 : 0);
    const height = 1.8 + sn * .14 + (parked ? .22 : 0);
    const sway = Math.sin(this.time * 1.9) * .03 + p.steer * .075;
    const lambda = parked ? 5 : 12;
    // Feed-forward the camera toward the car's travel so damping lag does not
    // stretch the chase distance at speed.
    const lagComp = parked ? 0 : clamp(Math.max(p.vLong, 0) / lambda, 0, 5);
    const targetX = p.x + bx * dist + rx * sway + fx * lagComp;
    const targetY = height + Math.sin(this.time * 12) * sn * .006;
    const targetZ = p.z + bz * dist + rz * sway + fz * lagComp;
    this.camera.position.x = damp(this.camera.position.x, targetX, lambda, dt);
    this.camera.position.y = damp(this.camera.position.y, targetY, lambda, dt);
    this.camera.position.z = damp(this.camera.position.z, targetZ, lambda, dt);
    const shakeAmt = this.shake + Math.max(0, sn - .55) * .075 + (nitro ? .05 : 0);
    if (shakeAmt > 0.001) {
      const t = this.time * 39;
      this.camera.position.x += Math.sin(t * 1.1) * shakeAmt * .22;
      this.camera.position.y += Math.cos(t * 1.7) * shakeAmt * .14;
      this.camera.position.z += Math.sin(t * 1.3) * shakeAmt * .12;
    }
    this.shake = Math.max(0, this.shake - dt * 3.3);
    const lookX = p.x + fx * (6.4 + sn * 3.4) + rx * p.steer * .45;
    const lookY = (parked ? 1.1 : .84) + Math.sin(this.time * 3) * .015;
    const lookZ = p.z + fz * (6.4 + sn * 3.4);
    this.cameraRoll = damp(this.cameraRoll, -p.steer * .024 - p.vLat * .0028, 6, dt);
    this.camera.up.set(Math.sin(this.cameraRoll), Math.cos(this.cameraRoll), 0);
    this.camera.lookAt(lookX, lookY, lookZ);
    const targetFov = 61 + sn * 10 + nitro * 4.5;
    this.camera.fov = damp(this.camera.fov, targetFov, 5, dt);
    this.camera.updateProjectionMatrix();
  }

  updateHud(dt) {
    const p = this.player;
    if (!p) return;
    const speed = Math.round(Math.abs(p.vLong) * 3.6);
    const speedEl = $('speed');
    if (this.hudCache.speed !== speed) { speedEl.textContent = String(speed).padStart(3, '0'); this.hudCache.speed = speed; }
    const gear = String(p.gear);
    if (this.hudCache.gear !== gear) { $('gear').textContent = gear; this.hudCache.gear = gear; }
    const rpmNorm = clamp(p.rpm / this.playerDef.engine.redline, 0, 1);
    const tach = $('tach-fill');
    tach.style.strokeDashoffset = String(490 - rpmNorm * 368);
    tach.classList.toggle('hot', rpmNorm > .86);
    const nitro = Math.round(p.nitro);
    $('nitro-fill').style.width = nitro + '%';
    const boostLabel = p.nitroActive ? 'BURN' : this.playerDef.engine.turbo ? (p.boost > .45 ? 'BOOST' : 'SPOOL') : 'WHINE';
    if (this.hudCache.boost !== boostLabel) { $('boost-label').textContent = boostLabel; this.hudCache.boost = boostLabel; }
    $('race-time').textContent = formatTime(this.raceTime);
    const district = this.world?.getDistrict(p.z);
    if (district && this.hudCache.district !== district.name) {
      $('district-name').textContent = district.name;
      this.hudCache.district = district.name;
    }
    const pos = this.getPosition();
    const posText = ordinal(pos);
    if (this.hudCache.pos !== posText) {
      $('position').textContent = posText;
      this.hudCache.pos = posText;
    }
    const dist = clamp(-p.z, 0, RACE_LENGTH);
    $('progress-fill').style.width = (dist / RACE_LENGTH * 100) + '%';
    $('progress-player').style.left = (dist / RACE_LENGTH * 100) + '%';
    const rem = Math.max(0, RACE_LENGTH - dist);
    const ptext = rem > 1000 ? (rem / 1000).toFixed(1) + ' KM' : Math.round(rem) + ' M';
    if (this.hudCache.rem !== ptext) { $('progress-text').textContent = ptext; this.hudCache.rem = ptext; }
    if (this.driftHold > 0 && p.drifting) {
      $('drift-badge').classList.add('show');
      $('drift-score').textContent = Math.round(this.driftScore).toLocaleString();
      $('drift-mult').textContent = 'x' + this.driftMult.toFixed(1);
    } else {
      $('drift-badge').classList.remove('show');
    }
    const speedlines = $('fx-speedlines');
    const op = clamp((speed - 105) / 190, 0, .7) + (p.nitroActive ? .18 : 0);
    speedlines.style.opacity = String(clamp(op, 0, .82));
    speedlines.style.transform = `rotate(${Math.sin(this.time * .8) * 2}deg) scale(${1 + clamp(op, 0, .4) * .08})`;
    this.flash = Math.max(0, this.flash - dt * 2.8);
    $('fx-flash').style.opacity = String(this.flash);
    this.hudClock += dt;
    if (this.hudClock > .09) {
      this.hudClock = 0;
      this.drawMinimap();
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) $('event-toast').classList.remove('show');
    }
  }

  getPosition() {
    if (this.state === 'finished' || this.state === 'busted') return this.finalPosition;
    let pos = 1;
    for (const r of this.rivals) {
      if (r.finished) { pos++; continue; }
      if (r.z < this.player.z) pos++;
    }
    return clamp(pos, 1, 4);
  }

  updateHeatHud(force = false) {
    if (!force && this.hudCache.heat === this.heat) return;
    this.hudCache.heat = this.heat;
    const n = Math.round(this.heat);
    $('heat-stars').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('');
    $('police-status').textContent = this.policeSpawned ? 'LAPD PURSUIT' : 'NO PURSUIT';
    $('police-status').classList.toggle('hot', this.policeSpawned);
  }

  updateBestHud() {
    const el = $('best-time');
    if (el) el.textContent = this.save.best ? `BEST ${formatTime(this.save.best)}` : 'BEST --:--.--';
  }

  drawMinimap() {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimap.width, h = this.minimap.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5,10,18,.72)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(150,198,255,.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(.5, .5, w - 1, h - 1);
    const roadX = w / 2;
    ctx.strokeStyle = 'rgba(170,210,245,.22)';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(roadX, 10); ctx.lineTo(roadX, h - 10); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,58,.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(roadX, 10); ctx.lineTo(roadX, h - 10); ctx.stroke();
    ctx.fillStyle = 'rgba(80,228,255,.75)';
    ctx.fillRect(roadX - 1, 7, 2, 4);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillRect(roadX - 1, h - 12, 2, 5);
    const mapZ = z => 11 + clamp(-z / RACE_LENGTH, 0, 1) * (h - 23);
    // District bands beside the route.
    const activeDistrict = this.world?.getDistrict(this.player?.z ?? 0);
    for (const d of this.world?.districts || []) {
      const top = mapZ(clamp(d.from, -RACE_LENGTH, 0));
      const bottom = mapZ(clamp(d.to, -RACE_LENGTH, 0));
      if (bottom - top < 1.5) continue;
      ctx.globalAlpha = d === activeDistrict ? .62 : .2;
      ctx.fillStyle = d.color;
      ctx.fillRect(roadX - 12, top, 3, bottom - top);
    }
    ctx.globalAlpha = 1;
    // traffic
    for (const t of this.traffic.cars) {
      if (!t) continue;
      ctx.fillStyle = 'rgba(170,185,205,.5)';
      ctx.fillRect(roadX + t.x * 1.6 - 1, mapZ(t.z) - 1, 2, 2);
    }
    // police
    for (const cop of this.police) {
      ctx.fillStyle = cop.red ? '#ff1838' : '#2f6dff';
      ctx.beginPath(); ctx.arc(roadX + cop.x * 1.8, mapZ(cop.z), 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // rivals
    for (const r of this.rivals) {
      ctx.fillStyle = r.def.colorCss;
      ctx.beginPath(); ctx.arc(roadX + r.x * 1.8, mapZ(r.z), 2.7, 0, Math.PI * 2); ctx.fill();
    }
    // player
    if (this.player) {
      const px = roadX + this.player.x * 1.8;
      const py = mapZ(this.player.z);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-this.player.yaw);
      ctx.fillStyle = '#50e4ff';
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.4, 4); ctx.lineTo(0, 2.5); ctx.lineTo(-3.4, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  showToast(text, type = '', duration = 2.2) {
    const el = $('event-toast');
    el.textContent = text;
    el.className = 'event-toast show ' + type;
    this.toastTimer = duration;
  }

  loop() {
    const dt = Math.min(this.clock.getDelta(), .05);
    this.time += dt;
    if (this.state === 'menu') {
      this.updateMenu(dt);
      this.world.update(dt, this.time, this.camera);
    } else if (this.state === 'countdown') {
      this.updateCountdown(dt);
      this.world.update(dt, this.time, this.camera);
    } else if (this.state === 'racing') {
      this.updateRace(dt);
      this.world.update(dt, this.time, this.camera);
    } else if (this.state === 'finished' || this.state === 'busted') {
      this.updateFinishCamera(dt);
      this.world.update(dt, this.time, this.camera);
      this.effects.update(dt);
      this.updateHud(dt);
    } else if (this.state === 'paused') {
      this.world.update(dt, this.time, this.camera);
    }
    this.updatePerf(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateFinishCamera(dt) {
    const p = this.player;
    if (!p) return;
    const yaw = p.yaw;
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    this.camera.position.x = damp(this.camera.position.x, p.x + bx * 6.1 + 1.0, 2.4, dt);
    this.camera.position.y = damp(this.camera.position.y, 2.35, 2.4, dt);
    this.camera.position.z = damp(this.camera.position.z, p.z + bz * 6.1, 2.4, dt);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(p.x, .8, p.z - 4);
    this.camera.fov = damp(this.camera.fov, 56, 2, dt);
    this.camera.updateProjectionMatrix();
    this.playerCar.position.set(p.x, 0, p.z);
    this.playerCar.rotation.y = p.yaw;
    p.vLong = damp(p.vLong, 0, 1.1, dt);
    p.z += -Math.cos(p.yaw) * p.vLong * dt;
    updateCarVisual(this.playerCar, dt, { speed: p.vLong, wheelSpin: p.wheelSpin, steer: 0, brake: true, underglow: .2 });
    this.effects.updateNitro(false);
  }

  updatePerf(dt) {
    this.perfAccum += dt;
    this.perfFrames++;
    this.perfClock += dt;
    if (this.perfClock > 2.2) {
      const avg = this.perfAccum / Math.max(this.perfFrames, 1);
      let changed = false;
      if (avg > .032 && this.pixelScale > .62) { this.pixelScale = Math.max(.62, this.pixelScale - .08); changed = true; }
      else if (avg < .019 && this.pixelScale < 1) { this.pixelScale = Math.min(1, this.pixelScale + .04); changed = true; }
      if (changed) this.applyPixelRatio();
      this.perfAccum = 0; this.perfFrames = 0; this.perfClock = 0;
    }
  }
}
