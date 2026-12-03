import * as THREE from 'three';
import { World } from './world.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { Player } from './player.js';
import { EnemyManager } from './enemies.js';
import { ProjectileManager } from './projectiles.js';
import { InputController } from './input.js';
import { UI } from './ui.js';
import { MISSIONS, MISSION_REWARDS, getMission, levelFromXp, xpIntoLevel } from './config.js';
import { loadSave, writeSave, resetSave } from './storage.js';
import { clamp, dist2, formatTime, rand } from './utils.js';

const ZERO_STEPS = [100, 200, 300, 400, 500, 600, 700];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.save = loadSave();

    // auto-tune first run on touch hardware so mid-range phones hold framerate
    const touchHardware = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
    if (touchHardware && !this.save.settings.mobileTuned) {
      this.save.settings.quality = 'medium';
      this.save.settings.renderScale = 0.9;
      this.save.settings.mobileTuned = true;
      try { writeSave(this.save); } catch {}
    }

    this.state = 'loading';
    this.mission = null;
    this.selectedMission = 1;
    this.missionTime = 0;
    this.objectives = [];
    this.activeObjectiveId = null;
    this.detection = 0;
    this.alarm = false;
    this.compromised = false;
    this.wasSpotted = false;
    this.zeroRange = 300;
    this.scopeRange = 0;
    this.interactPrompt = null;
    this.nearPickup = null;
    this.nearExtraction = false;
    this.kills = 0; this.headshots = 0; this.shots = 0; this.hits = 0;
    this.longest = 0; this.intel = 0; this.objectiveBonus = 0; this.completeTimer = 0;
    this.exfilTimer = 0; this.rangeTimer = 0; this.hudTimer = 0;
    this.fps = 60; this.fpsAcc = 0; this.fpsFrames = 0;
    this.elapsed = 0;
    this.lastHealth = 100;
    this.heartbeatT = 0;
    this.lastFrame = performance.now();
    this.pickups = [];
    this.objectiveMarkers = [];
    this.aimTouch = false;
    this.pointerLockWanted = false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, .025, 950);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.audio = new AudioEngine();
    this.audio.setVolume?.(this.save.settings.volume);
    this.world = new World(this.scene);
    this.effects = new Effects(this.scene);
    this.player = new Player(this.camera, this.world, this.effects, this.audio);
    this.player.vmRoot.visible = false;
    this.enemies = new EnemyManager(this.world, this.effects, this.audio);
    this.projectiles = new ProjectileManager(this.world, this.enemies, this.effects, this.audio, this.camera);
    this.ui = new UI(this);
    this.input = new InputController(canvas, this.inputCallbacks());
    this.bindProjectiles();
    this.bindEnemyEvents();
    this.bindWindow();
    this.applySettings();

    window.addEventListener('pointerdown', () => this.audio.init(), { once: true });
    window.addEventListener('keydown', () => this.audio.init(), { once: true });
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });

    window.__LONGSHOT__ = this;
    this.boot();
    this.lastFrame = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }

  inputCallbacks() {
    return {
      onFire: () => this.fire(),
      onReload: () => this.reload(),
      onCrouch: () => this.crouch(),
      onInteract: () => this.interact(),
      onZero: () => this.cycleZero(),
      onAimStart: () => this.aimStart(),
      onAimEnd: () => this.aimEnd(),
      onScopeToggle: () => this.toggleScope(),
      onZoom: dir => this.zoom(dir),
      onPause: () => this.state === 'playing' ? this.pause() : this.state === 'paused' ? this.resume() : null
    };
  }

  bindProjectiles() {
    this.projectiles.onHit = (result, info) => this.onBulletHit(result, info);
    this.projectiles.onImpact = info => this.onBulletImpact(info);
    this.projectiles.onDestructible = (d, dmg, point, dir) => this.onDestructible(d, dmg, point, dir);
    this.projectiles.onCinematicStart = p => {
      this.ui.showKillcam(true);
      this.ui.killcamStart(p.targetDist);
      document.getElementById('toast')?.classList.remove('show');
      document.getElementById('hit-info')?.classList.remove('show');
      this.player.vmRoot.visible = false;
      this.input.clear();
      this.audio.tone({ freq: 180, dur: .5, gain: .05, type: 'sine', slide: 70 });
    };
    this.projectiles.onCinematicImpact = (result, dist, p) => {
      this.ui.killcamImpact(result, dist, result?.head);
    };
    this.projectiles.onCinematicEnd = () => {
      this.ui.killcamEnd();
      if (this.state === 'playing') {
        this.ui.showHUD(true);
        this.ui.showScope(this.player.scoped);
      }
    };
  }

  bindEnemyEvents() {
    this.enemies.onKill = enemy => { /* main stats handled in onBulletHit / explosion */ };
    this.enemies.onAlarm = () => {
      if (!this.compromised) {
        this.compromised = true;
        this.ui.toast('<b>COMPROMISED</b> — HOSTILES HAVE YOUR POSITION', 3000);
        this.ui.killfeed('<b>ALARM</b> HOSTILES ALERTED');
      }
    };
    this.enemies.onSpot = () => {
      if (!this.wasSpotted) {
        this.wasSpotted = true;
        this.audio.radio();
      }
    };
  }

  bindWindow() {
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      if (e.key === 'Enter' && this.state === 'paused') this.resume();
    });
  }

  async boot() {
    this.ui.setLoading(8, 'CALIBRATING OPTICS…');
    await sleep(90);
    this.ui.setLoading(26, 'GENERATING TERRAIN…');
    this.world.quality = this.save.settings.quality;
    this.world.build({ weather: 'clear', timeKey: 'dawn', wind: { speed: 1.8, angle: 55 } });
    await sleep(60);
    this.ui.setLoading(62, 'PLACING VEGETATION & STRUCTURES…');
    await sleep(80);
    this.ui.setLoading(84, 'SYNCHRONISING BALLISTICS…');
    this.player.vmRoot.visible = false;
    this.state = 'menu';
    await sleep(120);
    this.ui.setLoading(100, 'READY');
    await sleep(180);
    this.ui.hideLoading();
    this.ui.showMenu();
    this.updateMenuCamera(0);
    this.ui.refreshMenu();
    this.resize();
  }

  applySettings() {
    const s = this.save.settings;
    const cap = s.quality === 'high' ? 1.8 : s.quality === 'medium' ? 1.25 : 1.0;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(clamp(dpr * (s.renderScale || 1), .6, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = !!s.shadows && s.quality !== 'low';
    this.renderer.toneMappingExposure = this.world.timeKey === 'night' ? 1.15 : 1.0;
    this.audio.setVolume?.(s.volume);
    this.audio.volume = s.volume;
    this.world.applyQuality(s.quality);
    const grain = document.getElementById('grain');
    if (grain) grain.style.display = s.grain ? 'block' : 'none';
    document.getElementById('set-invert') && (document.getElementById('set-invert').checked = !!s.invertY);
    document.getElementById('set-grain') && (document.getElementById('set-grain').checked = s.grain !== false);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  persist() { writeSave(this.save); }
  isMissionUnlocked(id) { return id === 1 || !!this.save.missions[id - 1]?.completed; }

  openBriefing(id) {
    const mission = getMission(id);
    if (!mission || !this.isMissionUnlocked(id)) return;
    this.selectedMission = id;
    this.audio.init();
    this.ui.showBriefing(mission);
  }

  launchMission() {
    const m = getMission(this.selectedMission);
    if (m) this.startMission(m.id);
  }

  async startMission(id) {
    const mission = getMission(id);
    if (!mission) return;
    this.selectedMission = id;
    this.audio.init();
    this.enemies.clear();
    this.projectiles.reset();
    this.effects.reset();
    this.ui.hideScreens();
    this.ui.showHUD(true);
    this.ui.showScope(false);
    this.ui.showKillcam(false);
    document.getElementById('touch-controls')?.classList.toggle('hidden', !this.input.isTouch);

    this.world.quality = this.save.settings.quality;
    this.world.build(mission);
    this.world.onThunder = delay => this.audio.thunder(delay);

    this.player.setLoadout(this.save.loadout.weapon, this.save.loadout.scope, this.save.loadout.skin);
    this.player.spawn(mission.spawn, this.save.loadout);
    this.player.vmRoot.visible = true;
    this.enemies.spawn(mission.enemies, this.player);
    this.enemies.alarm = false;

    this.mission = mission;
    this.missionTime = 0;
    this.kills = 0; this.headshots = 0; this.shots = 0; this.hits = 0;
    this.longest = 0; this.intel = 0; this.objectiveBonus = 0;
    this.completeTimer = 0; this.exfilTimer = 0;
    this.alarm = false; this.compromised = false; this.wasSpotted = false;
    this.detection = 0; this.zeroRange = 300; this.scopeRange = 0;
    this.lastHealth = this.player.health;
    this.interactPrompt = null; this.nearPickup = null; this.nearExtraction = false;
    this.pickups = []; this.objectiveMarkers = [];
    this.objectives = mission.objectives.map(def => ({ id: def.id, def, done: false, current: 0 }));
    this.activeObjectiveId = this.objectives[0]?.id || null;
    this.state = 'playing';
    this.input.enabled = true;
    this.input.clear();
    this.player.updateCamera(0, true);
    this.camera.position.set(this.player.pos.x, this.player.pos.y + 1.68, this.player.pos.z);
    this.camera.rotation.set(mission.spawn.pitch, mission.spawn.yaw, 0);

    this.audio.ambient(mission.weather, mission.timeKey);
    this.ui.setMission(mission);
    this.ui.showHUD(true);
    this.ui.showScope(false);
    this.ui.updateHUD(0, { fps: 60, range: 0 });
    this.spawnPickups(mission);
    this.setupObjectiveMarkers(mission);
    this.world.flashExtraction(false);
    this.ui.toast(`<b>OPERATION LIVE</b> — ${mission.name}`, 3200);
    this.audio.uiClick();
    setTimeout(() => this.canvas.requestPointerLock?.(), 120);
  }

  setupObjectiveMarkers(mission) {
    // static markers over sabotage objectives
    const tagMarkers = {};
    for (const def of mission.objectives) {
      if (def.type === 'destroy' && def.tag) tagMarkers[def.tag] = def.id;
    }
    for (const d of this.world.destructibles) {
      if (d.tag && tagMarkers[d.tag]) {
        const pos = d.center.clone(); pos.y += d.radius + .7;
        const marker = this.world.addMarker(pos, 0xf0a62c, 1.15);
        this.objectiveMarkers.push({ defId: tagMarkers[d.tag], tag: d.tag, marker, destructible: d });
      }
    }
    if (mission.extraction) {
      const ex = this.world.addExtraction(mission.extraction, mission.extraction.radius);
      ex.group.visible = false;
    }
  }

  spawnPickups(mission) {
    const spots = {
      1: [['ammo', 10, 98], ['med', -20, 50], ['ammo', -44, 22], ['ammo', -100, -54]],
      2: [['ammo', 30, 20], ['med', 43, -4], ['ammo', 85, 10], ['ammo', 62, -57]],
      3: [['ammo', -95, -10], ['med', -20, 45], ['ammo', 50, 70], ['ammo', 92, 50]]
    }[mission.id] || [];
    for (const [type, x, z] of spots) this.addPickup(type, x, z);
    for (const [x, z] of mission.intel || []) this.addPickup('intel', x, z);
  }

  addPickup(type, x, z) {
    const y = this.world.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    let color = 0x8ab36c, markerColor = 0x8fd6b0;
    if (type === 'ammo') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(.8, .5, .55), new THREE.MeshStandardMaterial({ color: 0x4c573d, roughness: .8, metalness: .2 }));
      box.position.y = .27; box.castShadow = true; g.add(box);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.42, .09), new THREE.MeshBasicMaterial({ color: 0xd6b352 }));
      stripe.position.set(0, .28, .281); g.add(stripe);
      color = 0xd6b352;
    } else if (type === 'med') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(.65, .42, .5), new THREE.MeshStandardMaterial({ color: 0xd8d4c2, roughness: .8 }));
      box.position.y = .23; box.castShadow = true; g.add(box);
      const crossMat = new THREE.MeshBasicMaterial({ color: 0xb53a2e });
      const c1 = new THREE.Mesh(new THREE.PlaneGeometry(.3, .1), crossMat); c1.position.set(0, .24, .256); g.add(c1);
      const c2 = new THREE.Mesh(new THREE.PlaneGeometry(.1, .3), crossMat); c2.position.set(0, .24, .257); g.add(c2);
      color = 0xb53a2e; markerColor = 0xc6d3a2;
    } else {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(.18, 0), new THREE.MeshBasicMaterial({ color: 0x9fd8c9 }));
      core.position.y = .65; g.add(core);
      const glow = new THREE.PointLight(0x7fd0bb, 1.2, 3.5, 2); glow.position.y = .8; g.add(glow);
      color = 0x9fd8c9; markerColor = 0x9fd8c9;
    }
    this.world.root.add(g);
    const marker = this.world.addMarker(new THREE.Vector3(x, y + 1.35, z), markerColor, .78);
    this.pickups.push({ type, group: g, x, z, y, marker, taken: false, radius: 2.6 });
  }

  updateMenuCamera(dt) {
    const t = this.elapsed;
    const frame = this.world.getScenicCamera(t);
    this.camera.position.copy(frame.pos);
    this.camera.lookAt(frame.look);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.player.vmRoot.visible = false;
    this.ui.showScope(false);
    this.world.update(Math.min(dt || .016, .05), null, t);
  }

  // ── gameplay actions ─────────────────────────────────
  aimStart() {
    if (this.state !== 'playing' || !this.player.alive) return;
    this.aimTouch = !this.save.settings.toggleAim ? true : !this.aimTouch;
    this.player.setAiming(this.aimTouch);
    if (this.aimTouch && this.save.settings.toggleAim) this.ui.toast('AIM ENGAGED', 900);
  }
  aimEnd() {
    if (this.state !== 'playing') return;
    if (!this.save.settings.toggleAim) { this.aimTouch = false; this.player.setAiming(false); }
  }
  toggleScope() {
    if (this.state !== 'playing' || !this.player.alive) return;
    this.audio.init();
    if (this.player.scoped) {
      this.player.setScoped(false);
      this.ui.showScope(false);
      this.audio.uiClick();
    } else {
      this.player.setScoped(true);
      this.ui.showScope(true);
      this.ui.scopeBump();
      this.audio.tone({ freq: 340, dur: .08, gain: .04, type: 'square' });
      setTimeout(() => this.audio.tone({ freq: 220, dur: .05, gain: .03, type: 'square' }), 70);
    }
  }
  zoom(dir) {
    if (this.state !== 'playing' || !this.player.alive || !this.player.scoped) return;
    if (dir > 0) this.player.zoomIn(); else this.player.zoomOut();
    this.audio.tone({ freq: 900, dur: .04, gain: .02, type: 'square' });
  }
  reload() {
    if (this.state !== 'playing' || !this.player.alive) return;
    if (this.player.startReload()) {
      this.ui.showScope(false);
      this.player.scoped = false;
    }
  }
  crouch() {
    if (this.state !== 'playing' || !this.player.alive) return;
    this.player.toggleCrouch();
  }
  cycleZero() {
    if (this.state !== 'playing') return;
    const i = ZERO_STEPS.indexOf(this.zeroRange);
    this.zeroRange = ZERO_STEPS[(i + 1) % ZERO_STEPS.length];
    this.ui.toast(`BALLISTIC ZERO <b>${this.zeroRange} m</b>`, 1200);
    this.audio.tone({ freq: 560, dur: .04, gain: .025, type: 'square' });
  }
  fire() {
    if (this.state !== 'playing' || !this.player.alive || this.projectiles.cinematic) return;
    this.audio.init();
    const weapon = this.player.tryFire(performance.now());
    if (!weapon) return;
    this.shots++;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let spread = .019;
    if (this.player.aiming) spread = .0055;
    if (this.player.scoped) spread = .00075;
    const speed = Math.hypot(this.player.vel.x, this.player.vel.z);
    spread *= 1 + speed * .25;
    if (!this.player.holdBreath) spread *= 1.35;
    if (this.player.crouched) spread *= .8;
    const origin = this.camera.position.clone().addScaledVector(forward, .35);
    this.projectiles.fire({
      origin, direction: forward, weapon, zeroRange: this.zeroRange,
      wind: this.world.wind, spread, cinematicEnabled: !!this.save.settings.killcam
    });
    this.enemies.onGunshot(this.player.pos, this.player.pos, 150);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.effects.casing(this.player.getMuzzleWorld().add(new THREE.Vector3(0, -.05, 0)), right);
    this.scopeRange = 0;
    if (this.player.scoped) this.ui.scopeBump();
  }

  onBulletHit(result, info) {
    if (!result) return;
    this.hits++;
    const dist = info.dist ?? info.projectile.dist;
    this.longest = Math.max(this.longest, dist);
    if (result.head) this.headshots++;
    this.ui.hitmarker(result.head, result.killed);
    if (result.killed) {
      this.kills++;
      const enemy = result.enemy;
      const label = result.head ? 'HEADSHOT' : 'ELIMINATED';
      this.ui.killfeed(`<b>${label}</b> · ${enemy.name || 'HOSTILE'} · ${Math.round(dist)} m`);
      this.ui.hitInfo(`${label} +${result.head ? 150 : 100} XP${dist > 250 ? ' · LONGSHOT' : ''}`);
      if (!this.projectiles.cinematic) this.audio.killConfirm();
      if (dist > 220) this.objectiveBonus += 50;
      this.checkObjectives();
    } else {
      this.ui.hitInfo(result.head ? 'HEADSHOT — TARGET MOVING' : 'TARGET HIT');
    }
    if (dist > 450) this.save.stats.longest = Math.max(this.save.stats.longest || 0, dist);
  }

  onBulletImpact(info) {
    const p = info.projectile;
    if (!p) return;
    // near-miss impacts can alert nearby sentries
    if (info.hit && info.hit.point) {
      this.enemies.onGunshot(info.hit.point, this.player.pos, 38);
    }
  }

  onDestructible(d, damage, point, dir) {
    const destroyed = this.world.damageDestructible(d, damage);
    if (destroyed) {
      const center = d.center.clone();
      if (d.explosive) {
        this.effects.explosion(center, d.radiusBig || 7);
        this.audio.explosion(30);
        this.enemies.damageArea(center, d.radiusBig || 7, 150);
        this.enemies.onExplosion(center, 26);
        this.ui.killfeed(`<b>MATERIEL DESTROYED</b> · ${d.type.toUpperCase()}`);
      } else {
        this.effects.impact(point, dir.clone().negate(), 'metal', 20);
        this.audio.impact(25);
        this.ui.killfeed(`<b>OBJECTIVE DESTROYED</b> · ${d.type.toUpperCase()}`);
      }
      for (const om of this.objectiveMarkers) {
        if (om.destructible === d) { this.world.removeMarker(om.marker); om.marker = null; }
      }
      this.checkObjectives();
    }
    return destroyed;
  }

  // ── objectives ───────────────────────────────────────
  checkObjectives(dt = 0) {
    if (!this.mission || this.state !== 'playing') return;
    let changed = false;
    let nonReachDone = true;
    for (const o of this.objectives) {
      if (o.done) continue;
      const def = o.def;
      if (def.type === 'eliminate') {
        const target = this.enemies.enemies.find(e => e.id === def.targetId);
        if (target && !target.alive) { o.done = true; o.current = 1; changed = true; this.onObjectiveComplete(o); }
      } else if (def.type === 'eliminateCount') {
        const count = this.enemies.countKilledRole(def.role);
        o.current = count;
        if (count >= def.count) { o.done = true; changed = true; this.onObjectiveComplete(o); }
      } else if (def.type === 'destroy') {
        const count = this.world.destructibles.filter(x => x.tag === def.tag && !x.alive).length;
        o.current = count;
        if (count >= def.count) { o.done = true; changed = true; this.onObjectiveComplete(o); }
      }
    }
    for (const o of this.objectives) if (!o.done && o.def.type !== 'reach') nonReachDone = false;
    const reach = this.objectives.find(o => o.def.type === 'reach');
    if (reach && !reach.done && nonReachDone) {
      const ex = this.world.extraction;
      if (ex) {
        ex.group.visible = true;
        const d = dist2(this.player.pos.x, this.player.pos.z, ex.pos.x, ex.pos.z);
        this.nearExtraction = d < ex.radius + 2;
        if (d < ex.radius) {
          this.exfilTimer += dt || .016;
          if (this.exfilTimer > 1.1) {
            reach.done = true; changed = true; this.onObjectiveComplete(reach);
          }
        } else this.exfilTimer = 0;
      }
    }
    if (changed) {
      this.activeObjectiveId = this.objectives.find(o => !o.done)?.id || null;
      this.updateObjectiveMarkersState();
      this.ui.updateHUD(0, { fps: Math.round(this.fps), range: this.scopeRange });
    }
    if (this.objectives.every(o => o.done) && this.completeTimer <= 0) {
      this.completeTimer = 1.5;
      this.ui.toast('<b>AREA SECURED</b> — EXTRACTION CONFIRMED', 2500);
    }
  }

  onObjectiveComplete(o) {
    this.objectiveBonus += 200;
    this.ui.toast(`<b>OBJECTIVE COMPLETE</b> — ${o.def.label}`, 2600);
    this.audio.tone({ freq: 520, dur: .18, gain: .05, type: 'triangle', slide: 780 });
    const markers = this.objectiveMarkers.filter(m => m.defId === o.id && m.marker);
    for (const m of markers) { this.world.removeMarker(m.marker); m.marker = null; }
    if (o.def.type !== 'reach' && this.objectives.filter(x => x.def.type !== 'reach').every(x => x.done)) {
      this.world.flashExtraction(true);
      const ex = this.mission.extraction;
      this.ui.toast(`<b>EXFIL AVAILABLE</b> — ${ex.label}`, 3200);
    }
  }

  updateObjectiveMarkersState() {
    // markers for already destroyed objectives may remain if destroyed outside hit event
    for (const m of this.objectiveMarkers) {
      if (m.marker && m.destructible && !m.destructible.alive) { this.world.removeMarker(m.marker); m.marker = null; }
    }
  }

  currentObjectivePoint() {
    if (!this.mission) return null;
    for (const o of this.objectives) {
      if (o.done) continue;
      const def = o.def;
      if (def.type === 'eliminate') {
        const target = this.enemies.enemies.find(e => e.id === def.targetId);
        if (target && target.alive) return { x: target.group.position.x, z: target.group.position.z };
      } else if (def.type === 'eliminateCount') {
        const alive = this.enemies.enemies.filter(e => e.alive && e.role === def.role);
        if (alive.length) {
          alive.sort((a, b) => dist2(a.group.position.x, a.group.position.z, this.player.pos.x, this.player.pos.z) - dist2(b.group.position.x, b.group.position.z, this.player.pos.x, this.player.pos.z));
          return { x: alive[0].group.position.x, z: alive[0].group.position.z };
        }
      } else if (def.type === 'destroy') {
        const alive = this.world.destructibles.filter(d => d.alive && d.tag === def.tag);
        if (alive.length) {
          alive.sort((a, b) => dist2(a.center.x, a.center.z, this.player.pos.x, this.player.pos.z) - dist2(b.center.x, b.center.z, this.player.pos.x, this.player.pos.z));
          return { x: alive[0].center.x, z: alive[0].center.z };
        }
      } else if (def.type === 'reach') {
        const ex = this.mission.extraction;
        return { x: ex.x, z: ex.z };
      }
    }
    return this.mission.extraction ? { x: this.mission.extraction.x, z: this.mission.extraction.z } : null;
  }

  // ── interactions ─────────────────────────────────────
  updateInteractions() {
    this.nearPickup = null;
    let best = 3.1;
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      const d = Math.hypot(pk.x - this.player.pos.x, pk.z - this.player.pos.z);
      if (d < best) { best = d; this.nearPickup = pk; }
    }
    this.nearExtraction = false;
    this.interactPrompt = null;
    if (this.nearPickup) {
      this.interactPrompt = this.nearPickup.type === 'intel' ? 'RECOVER INTEL' : this.nearPickup.type === 'med' ? 'TAKE MEDKIT' : 'RESUPPLY AMMO';
    } else if (this.world.extraction?.group.visible) {
      const d = dist2(this.player.pos.x, this.player.pos.z, this.world.extraction.pos.x, this.world.extraction.pos.z);
      if (d < this.world.extraction.radius + 2) {
        const allOther = this.objectives.filter(o => o.def.type !== 'reach').every(o => o.done);
        if (allOther) { this.nearExtraction = true; this.interactPrompt = 'CALL EXFIL'; }
      }
    }
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      pk.group.rotation.y += .008;
      if (pk.marker) pk.marker.sprite.position.y = pk.y + 1.35 + Math.sin(this.elapsed * 2 + pk.x) * .1;
    }
  }

  interact() {
    if (this.state !== 'playing' || !this.player.alive) return;
    if (this.nearPickup && !this.nearPickup.taken) {
      const pk = this.nearPickup;
      pk.taken = true;
      pk.group.visible = false;
      if (pk.marker) { this.world.removeMarker(pk.marker); pk.marker = null; }
      if (pk.type === 'ammo') {
        this.player.addAmmo(1);
        this.ui.toast('<b>RESUPPLIED</b> — AMMUNITION RESTORED', 1600);
      } else if (pk.type === 'med') {
        this.player.heal(45);
        this.ui.toast('<b>MEDKIT</b> — HEALTH RESTORED', 1600);
      } else {
        this.intel++;
        this.save.credits += 75;
        this.objectiveBonus += 150;
        this.ui.toast('<b>INTEL RECOVERED</b> — +75 ⌬ · +150 XP', 2200);
        this.audio.radio();
      }
      this.audio.uiClick();
      return;
    }
    if (this.nearExtraction) {
      const reach = this.objectives.find(o => o.def.type === 'reach' && !o.done);
      if (reach) {
        reach.done = true;
        this.onObjectiveComplete(reach);
        this.activeObjectiveId = this.objectives.find(o => !o.done)?.id || null;
        this.completeTimer = 1.2;
        this.ui.toast('<b>EXFIL CONFIRMED</b> — MOVING TO DEBRIEF', 1800);
      }
    }
  }

  // ── loop ─────────────────────────────────────────────
  loop(t) {
    requestAnimationFrame(tt => this.loop(tt));
    const now = t || performance.now();
    let dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (!isFinite(dt) || dt <= 0) dt = .016;
    dt = Math.min(dt, .05);
    this.elapsed += dt;
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc >= .5) { this.fps = Math.round(this.fpsFrames / this.fpsAcc); this.fpsAcc = 0; this.fpsFrames = 0; }

    if (this.state === 'playing') this.updatePlaying(dt);
    else if (this.state === 'menu') this.updateMenuCamera(dt);

    if (this.state === 'paused') {
      // frozen frame; still render
    }

    this.render();
  }

  updatePlaying(dt) {
    const cin = this.projectiles.cinematic;
    if (cin) {
      this.input.consumeLook();
      this.player.vmRoot.visible = false;
      const st = this.projectiles.timeScale;
      this.enemies.update(dt * st, this.player, this.elapsed);
      this.world.update(dt * st, this.player.pos, this.elapsed);
      this.projectiles.update(dt);
      this.effects.update(dt * st);
      this.player.cooldown = Math.max(0, this.player.cooldown - dt * st);
      this.missionTime += dt * st;
      const ov = this.projectiles.getCameraOverride();
      if (ov) {
        this.camera.position.copy(ov.pos);
        this.camera.lookAt(ov.look);
      }
      return;
    }

    const look = this.input.consumeLook();
    const st = this.save.settings;
    const scopeSens = st.scopeSensitivity * (4 / Math.max(1, this.player.zoomMag));
    this.player.look(look.x, look.y * (st.invertY ? -1 : 1), st.sensitivity, scopeSens);
    if (!this.aimTouch) this.player.setAiming(false);

    const move = this.input.getMove();
    this.player.update(dt, move, this.elapsed);
    this.world.update(dt, this.player.pos, this.elapsed);
    this.enemies.update(dt, this.player, this.elapsed);
    this.projectiles.update(dt);
    this.effects.update(dt);

    this.missionTime += dt;
    this.detection = this.enemies.detection;
    this.alarm = this.enemies.alarm;
    this.updateInteractions();
    if (this.completeTimer > 0) {
      this.completeTimer -= dt;
      if (this.completeTimer <= 0 && !this.projectiles.cinematic) { this.finishMission(); return; }
    }
    // range finder
    this.rangeTimer -= dt;
    if (this.player.scoped && this.rangeTimer <= 0) {
      this.rangeTimer = .22;
      const origin = this.camera.position;
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const far = origin.clone().addScaledVector(dir, 1000);
      const wh = this.world.raycastWorld(origin, far);
      const eh = this.enemies.raycastEnemies(origin, far);
      let range = 0;
      if (eh && (!wh || eh.dist < wh.dist)) range = eh.dist;
      else if (wh) range = wh.dist;
      this.scopeRange = Math.round(range);
    }
    // scope visibility sync (suppress while the killcam owns the camera)
    this.ui.showScope(this.player.scoped && !this.projectiles.cinematic);
    // health / damage feedback
    if (this.player.health < this.lastHealth) {
      const dmg = this.lastHealth - this.player.health;
      const dmgEl = document.getElementById('damage');
      if (dmgEl) {
        dmgEl.classList.remove('flash');
        void dmgEl.offsetWidth;
        dmgEl.classList.add('flash');
        setTimeout(() => dmgEl.classList.remove('flash'), 160);
      }
      this.player.shake = Math.min(1.5, this.player.shake + dmg * .02);
      if (dmg > 5) this.ui.hitInfo('TAKING FIRE');
      this.audio.impact(5);
      this.lastHealth = this.player.health;
    } else this.lastHealth = this.player.health;
    if (this.player.health < 35) {
      this.heartbeatT -= dt;
      if (this.heartbeatT <= 0) { this.heartbeatT = 1.3; this.audio.heartbeat(); }
    }
    if (!this.player.alive) { this.failMission('You were eliminated by hostile fire.'); return; }
    // check objective state every frame (destroyed count, extraction)
    this.checkObjectives(dt);
    // hud
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = .08;
      this.ui.updateHUD(dt, { fps: this.fps, range: this.scopeRange });
    }
    if (this.completeTimer > 0) this.ui.showHUD(true);
  }

  render() {
    if (this.state === 'menu') {
      // camera set in updateMenuCamera
    } else if (this.state === 'playing' || this.state === 'paused' || this.state === 'debrief' || this.state === 'failed') {
      if (!this.projectiles.cinematic) {
        // player camera has been set in update
      } else {
        const ov = this.projectiles.getCameraOverride();
        if (ov) { this.camera.position.copy(ov.pos); this.camera.lookAt(ov.look); }
      }
    } else if (this.state === 'loading') {
      // static
    }
    this.renderer.render(this.scene, this.camera);
  }

  pause() {
    if (this.state !== 'playing') return;
    if (this.projectiles.cinematic) this.projectiles.cancelCinematic();
    this.state = 'paused';
    this.input.enabled = false;
    this.input.clear();
    this.audio.stopAmbient?.();
    try { document.exitPointerLock?.(); } catch {}
    this.ui.showPause();
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.enabled = true;
    this.ui.hideScreens();
    this.ui.showHUD(true);
    this.ui.showScope(this.player.scoped);
    this.ui.showKillcam(false);
    this.audio.ambient(this.mission.weather, this.mission.timeKey);
    this.lastFrame = performance.now();
    this.lastHealth = this.player.health;
  }

  finishMission() {
    if (this.state !== 'playing') return;
    this.state = 'debrief';
    this.input.enabled = false;
    this.audio.stopAmbient();
    this.projectiles.cancelCinematic();
    this.world.flashExtraction(true);
    const accuracy = this.shots ? this.hits / this.shots : 0;
    const stealth = !this.compromised;
    const stars = clamp(1 + (stealth ? 1 : 0) + (accuracy >= .55 ? 1 : 0), 1, 3);
    const score = Math.round(this.kills * 120 + this.headshots * 150 + this.longest * 1.4 + this.objectiveBonus + (stealth ? 500 : 0) + accuracy * 400);
    const xp = Math.round(this.kills * 100 + this.headshots * 75 + this.objectiveBonus + 500 + (stealth ? 300 : 0) + stars * 100 + this.intel * 75);
    const credits = Math.round(MISSION_REWARDS.base + this.kills * MISSION_REWARDS.perKill + (stealth ? MISSION_REWARDS.stealthBonus : 0) + this.intel * 75);
    this.save.xp += xp;
    this.save.credits += credits;
    this.save.stats.kills = (this.save.stats.kills || 0) + this.kills;
    this.save.stats.headshots = (this.save.stats.headshots || 0) + this.headshots;
    this.save.stats.shots = (this.save.stats.shots || 0) + this.shots;
    this.save.stats.hits = (this.save.stats.hits || 0) + this.hits;
    this.save.stats.longest = Math.max(this.save.stats.longest || 0, this.longest);
    this.save.stats.missions = (this.save.stats.missions || 0) + 1;
    const rec = this.save.missions[this.mission.id] || { completed: false, stars: 0, best: 0 };
    rec.completed = true;
    rec.stars = Math.max(rec.stars || 0, stars);
    rec.best = Math.max(rec.best || 0, score);
    this.save.missions[this.mission.id] = rec;
    this.persist();
    this.audio.missionComplete();
    this.ui.showDebrief({
      missionId: this.mission.id, missionName: this.mission.name, stars, score,
      kills: this.kills, headshots: this.headshots, accuracy: Math.round(accuracy * 100),
      longest: this.longest, time: this.missionTime, stealth, xp, credits
    });
    this.ui.refreshMenu();
  }

  failMission(reason) {
    if (this.state !== 'playing' && this.state !== 'debrief') return;
    this.state = 'failed';
    this.input.enabled = false;
    this.audio.stopAmbient();
    this.projectiles.cancelCinematic();
    this.ui.showFailed(reason);
    this.audio.missionFailed();
  }

  retryMission() {
    if (this.mission) this.startMission(this.mission.id);
    else this.startMission(this.selectedMission);
  }
  nextMission() {
    const next = getMission((this.mission?.id || this.selectedMission) + 1);
    if (next && this.isMissionUnlocked(next.id)) this.startMission(next.id);
    else this.toMenu();
  }
  toMenu() {
    this.state = 'menu';
    this.input.enabled = false;
    this.input.clear();
    this.ui.showKillcam(false);
    this.audio.stopAmbient();
    this.projectiles.reset();
    this.effects.reset();
    this.enemies.clear();
    this.ui.showMenu();
    this.world.quality = this.save.settings.quality;
    this.world.build({ weather: 'clear', timeKey: 'dawn', wind: { speed: 1.8, angle: 55 } });
    this.world.onThunder = null;
    this.player.vmRoot.visible = false;
    this.player.scoped = false;
    this.selectedMission = 1;
    this.ui.refreshMenu();
    this.updateMenuCamera(0);
  }

  resetProgress() {
    this.save = resetSave();
    this.persist();
    this.applySettings();
    this.ui.refreshMenu();
    this.ui.refreshSettings();
    this.ui.toast('<b>PROGRESS RESET</b> — ALL OPERATIONS LOCKED', 2600);
  }

  // debug helpers used by automated visual checks
  debugStart(id = 1) { this.startMission(id); }
  debugTeleport(x, z, yaw = this.player.yaw, pitch = this.player.pitch) {
    if (!this.player) return;
    this.player.pos.set(x, this.world.heightAt(x, z), z);
    this.player.yaw = yaw; this.player.pitch = pitch;
    this.player.updateCamera(0, true);
    this.player.pos.y = this.world.heightAt(x, z);
  }
  debugAimAt(x, y, z) {
    const eye = this.camera.position.clone();
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    this.player.yaw = Math.atan2(-dx, -dz);
    this.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this.player.updateCamera(0, true);
  }
  debugKillAll() {
    for (const e of this.enemies.enemies) if (e.alive) this.enemies.kill(e, 'head');
    this.checkObjectives();
  }
  debugWin() {
    for (const o of this.objectives) if (!o.done) { o.done = true; this.objectiveBonus += 100; }
    this.completeTimer = .2;
    this.activeObjectiveId = null;
  }
  debugShoot() { this.fire(); }
}
