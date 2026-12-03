import { WEAPONS, SCOPES, SKINS, MISSIONS, getWeapon, getScope, getSkin, levelFromXp, xpIntoLevel, XP_LEVEL } from './config.js';
import { clamp, formatTime, pad } from './utils.js';

const $ = id => document.getElementById(id);
const PANELS = ['panel-missions', 'panel-armory', 'panel-settings', 'panel-intel', 'briefing', 'debrief', 'failed', 'pause'];

export class UI {
  constructor(game) {
    this.game = game;
    this.toastTimer = null;
    this.hitTimer = null;
    this.hitInfoTimer = null;
    this.objSignature = '';
    this.compassBuilt = false;
    this.compassTicks = null;
    this.lastHud = 0;
    this.killcamOn = false;
    this.armorySel = null;
    this.resetArmed = false;
    this.bind();
  }

  bind() {
    const g = this.game;
    $('nav-deploy')?.addEventListener('click', () => { g.audio.uiClick(); this.showMissions(); });
    $('nav-armory')?.addEventListener('click', () => { g.audio.uiClick(); this.showArmory(); });
    $('nav-settings')?.addEventListener('click', () => { g.audio.uiClick(); this.showSettings(); });
    $('nav-intel')?.addEventListener('click', () => { g.audio.uiClick(); this.showIntel(); });
    document.querySelectorAll('.back-btn').forEach(b => b.addEventListener('click', () => {
      g.audio.uiClick();
      if (g.state === 'paused') { this.showPause(); } else this.showMenu();
    }));
    $('mission-cards')?.addEventListener('click', e => {
      const card = e.target.closest('.mission-card');
      if (!card || card.classList.contains('locked')) return;
      const id = Number(card.dataset.mission);
      g.audio.uiClick();
      g.openBriefing(id);
    });
    $('btn-launch')?.addEventListener('click', () => { g.audio.uiClick(); g.launchMission(); });
    $('btn-debrief-menu')?.addEventListener('click', () => { g.audio.uiClick(); g.toMenu(); });
    $('btn-debrief-retry')?.addEventListener('click', () => { g.audio.uiClick(); g.retryMission(); });
    $('btn-debrief-next')?.addEventListener('click', () => { g.audio.uiClick(); g.nextMission(); });
    $('btn-fail-menu')?.addEventListener('click', () => { g.audio.uiClick(); g.toMenu(); });
    $('btn-fail-retry')?.addEventListener('click', () => { g.audio.uiClick(); g.retryMission(); });
    $('btn-resume')?.addEventListener('click', () => { g.audio.uiClick(); g.resume(); });
    $('btn-pause-settings')?.addEventListener('click', () => { g.audio.uiClick(); this.showSettings(); });
    $('btn-abort')?.addEventListener('click', () => { g.audio.uiClick(); g.toMenu(); });
    $('btn-pause')?.addEventListener('click', () => { g.audio.uiClick(); g.pause(); });
    $('btn-pause-mobile')?.addEventListener('click', () => { g.audio.uiClick(); g.pause(); });
    $('armory-equip')?.addEventListener('click', () => { g.audio.uiClick(); this.armoryEquip(); });
    $('weapon-list')?.addEventListener('click', e => this.armoryPick(e, 'weapon'));
    $('scope-list')?.addEventListener('click', e => this.armoryPick(e, 'scope'));
    $('skin-list')?.addEventListener('click', e => this.armoryPick(e, 'skin'));
    $('quality-grid')?.addEventListener('click', e => {
      const b = e.target.closest('button[data-quality]');
      if (b) this.setQuality(b.dataset.quality);
    });
    const bindRange = (id, key, outId, fmt) => {
      const el = $(id); if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        g.save.settings[key] = v;
        const out = $(outId); if (out) out.textContent = fmt ? fmt(v) : v.toFixed(2);
        g.applySettings();
        g.persist();
      });
    };
    bindRange('set-sens', 'sensitivity', 'out-sens', v => v.toFixed(2));
    bindRange('set-scope-sens', 'scopeSensitivity', 'out-scope-sens', v => v.toFixed(2));
    bindRange('set-volume', 'volume', 'out-volume', v => Math.round(v * 100));
    bindRange('set-scale', 'renderScale', 'out-scale', v => v.toFixed(2));
    const bindCheck = (id, key) => {
      const el = $(id); if (!el) return;
      el.addEventListener('change', () => { g.save.settings[key] = el.checked; g.applySettings(); g.persist(); });
    };
    bindCheck('set-invert', 'invertY');
    bindCheck('set-toggle-aim', 'toggleAim');
    bindCheck('set-killcam', 'killcam');
    bindCheck('set-shadows', 'shadows');
    bindCheck('set-grain', 'grain');
    $('settings-reset')?.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        $('settings-reset').textContent = 'TAP AGAIN TO CONFIRM RESET';
        setTimeout(() => { this.resetArmed = false; const b = $('settings-reset'); if (b) b.textContent = 'RESET PROGRESS'; }, 3000);
      } else {
        g.resetProgress();
      }
    });
    // menu button hover audio
    document.querySelectorAll('.menu-btn, .mission-card, .weapon-card, .scope-card, .skin-card').forEach(b => {
      b.addEventListener('mouseenter', () => g.audio.uiHover());
    });
  }

  // ── screens ──────────────────────────────────────────
  hideScreens() {
    $('loading')?.classList.add('hidden');
    $('screen-menu')?.classList.add('hidden');
    for (const id of PANELS) $(id)?.classList.add('hidden');
    $('rotate')?.classList.remove('shown');
  }
  showMenu() {
    this.hideScreens();
    $('screen-menu')?.classList.remove('hidden');
    this.showHUD(false); $('scope')?.classList.add('hidden'); $('killcam')?.classList.add('hidden');
    $('touch-controls')?.classList.add('hidden');
    $('toast')?.classList.remove('show');
    this.refreshMenu();
    this.game.state = 'menu';
  }
  showPanel(id) {
    $('screen-menu')?.classList.add('hidden');
    for (const p of PANELS) $(p)?.classList.add('hidden');
    $(id)?.classList.remove('hidden');
  }
  closePanel() {
    if (this.game.state === 'paused') this.showPause();
    else this.showMenu();
  }
  showMissions() {
    this.renderMissionCards();
    this.showPanel('panel-missions');
  }
  showArmory() {
    const s = this.game.save;
    this.armorySel = { cat: 'weapon', id: s.loadout.weapon };
    this.renderArmory();
    this.showPanel('panel-armory');
  }
  showSettings() {
    this.refreshSettings();
    this.showPanel('panel-settings');
  }
  showIntel() { this.showPanel('panel-intel'); }

  showPause() {
    $('screen-menu')?.classList.add('hidden');
    for (const p of PANELS) if (p !== 'pause') $(p)?.classList.add('hidden');
    $('pause')?.classList.remove('hidden');
    $('hud')?.classList.add('hidden');
    $('scope')?.classList.add('hidden');
    $('touch-controls')?.classList.add('hidden');
  }

  setLoading(progress, text) {
    const f = $('load-fill'); if (f) f.style.width = `${clamp(progress, 0, 100)}%`;
    const s = $('load-status'); if (s && text) s.textContent = text;
  }
  hideLoading() { $('loading')?.classList.add('hidden'); }

  refreshMenu() {
    const s = this.game.save;
    const lvl = levelFromXp(s.xp);
    $('menu-level').textContent = `LV ${lvl}`;
    $('menu-xp-fill').style.width = `${(xpIntoLevel(s.xp) / XP_LEVEL) * 100}%`;
    $('menu-xp-text').textContent = `${xpIntoLevel(s.xp)} / ${XP_LEVEL} XP`;
    document.querySelectorAll('.credits-value').forEach(el => el.textContent = s.credits);
    $('menu-credits').textContent = s.credits;
    const w = getWeapon(s.loadout.weapon), sc = getScope(s.loadout.scope), sk = getSkin(s.loadout.skin);
    $('loadout-weapon').textContent = w.name;
    $('loadout-scope').textContent = `${sc.mag.toFixed(1)}× OPTIC · ${sk.name}`;
    $('lo-dmg').textContent = w.damage;
    $('lo-vel').textContent = w.muzzle;
    $('lo-mag').textContent = w.magSize;
    $('stat-missions').textContent = s.stats.missions || 0;
    $('stat-kills').textContent = s.stats.kills || 0;
    $('stat-longest').textContent = `${Math.round(s.stats.longest || 0)} m`;
    const hs = s.stats.hits ? Math.round((s.stats.headshots / Math.max(1, s.stats.kills)) * 100) : 0;
    $('stat-hs').textContent = `${hs}%`;
  }

  renderMissionCards() {
    const s = this.game.save;
    const host = $('mission-cards'); if (!host) return;
    host.innerHTML = MISSIONS.map(m => {
      const unlocked = this.game.isMissionUnlocked(m.id);
      const rec = s.missions[m.id] || {};
      const stars = rec.stars || 0;
      const starText = '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars);
      return `<button class="mission-card ${unlocked ? '' : 'locked'}" data-mission="${m.id}" data-num="0${m.id}">
        <div class="mc-eyebrow">${m.operation} ${rec.completed ? '// COMPLETE' : ''}</div>
        <h3>${m.name}</h3>
        <div class="mc-loc">${m.location}</div>
        <div class="mc-desc">${m.desc.slice(0, 152)}…</div>
        <div class="mc-meta"><span>${m.weatherLabel}</span><span>${m.time}</span><span>THREAT <b>${m.threat}</b></span></div>
        <div class="mc-meta"><span class="mc-stars">${starText}</span><span>${rec.best ? 'BEST ' + rec.best : 'NO RECORD'}</span></div>
        <div class="mc-deploy"><span>OPEN BRIEFING →</span></div>
        ${unlocked ? '' : '<div class="mc-lock">🔒 COMPLETE PREVIOUS OPERATION</div>'}
      </button>`;
    }).join('');
  }

  // ── briefing ─────────────────────────────────────────
  showBriefing(mission) {
    $('brief-op').textContent = mission.operation;
    $('brief-name').textContent = mission.name;
    $('brief-location').textContent = mission.location;
    $('brief-time').textContent = mission.time;
    $('brief-weather').textContent = mission.weatherLabel;
    $('brief-diff').textContent = `THREAT: ${mission.threat}`;
    $('brief-desc').textContent = mission.desc;
    $('brief-objectives').innerHTML = mission.objectives.map(o => `<li>${o.label}</li>`).join('');
    const s = this.game.save;
    const w = getWeapon(s.loadout.weapon), sc = getScope(s.loadout.scope), sk = getSkin(s.loadout.skin);
    $('brief-loadout').textContent = `${w.name} · ${sc.mag.toFixed(1)}× · ${sk.name}`;
    $('brief-wind').textContent = `WIND: ${mission.wind.speed.toFixed(1)} m/s @ ${mission.wind.angle}° · ${mission.weatherLabel}`;
    this.showPanel('briefing');
  }

  // ── armory ───────────────────────────────────────────
  armoryPick(e, cat) {
    const el = e.target.closest(`[data-${cat}]`);
    if (!el) return;
    this.armorySel = { cat, id: el.dataset[cat] };
    this.game.audio.uiClick();
    this.renderArmory();
  }

  renderArmory() {
    const s = this.game.save;
    document.querySelectorAll('.credits-value').forEach(el => el.textContent = s.credits);
    const wl = $('weapon-list');
    if (wl) wl.innerHTML = Object.values(WEAPONS).map(w => {
      const owned = s.weapons[w.id];
      const sel = this.armorySel?.cat === 'weapon' && this.armorySel.id === w.id;
      return `<button class="weapon-card ${sel ? 'selected' : ''}" data-weapon="${w.id}">
        <span class="wc-type">${w.type}</span>
        <div class="wc-name">${w.name}</div>
        <div class="wc-stats"><span>DMG <b>${w.damage}</b></span><span>VEL <b>${w.muzzle}</b></span><span>MAG <b>${w.magSize}</b></span></div>
        <span class="wc-state ${owned ? 'owned' : ''}">${owned ? (s.loadout.weapon === w.id ? 'EQUIPPED' : 'OWNED') : `<span class="wc-cost">⌬ ${w.cost}</span>`}</span>
      </button>`;
    }).join('');
    const sl = $('scope-list');
    if (sl) sl.innerHTML = Object.values(SCOPES).map(sc => {
      const owned = s.scopes[sc.id];
      const sel = this.armorySel?.cat === 'scope' && this.armorySel.id === sc.id;
      return `<button class="scope-card ${sel ? 'selected' : ''}" data-scope="${sc.id}"><b>${sc.mag.toFixed(1)}×</b>${owned ? (s.loadout.scope === sc.id ? 'EQUIPPED' : sc.name) : `<span class="cost">⌬ ${sc.cost}</span>`}</button>`;
    }).join('');
    const kl = $('skin-list');
    if (kl) kl.innerHTML = Object.values(SKINS).map(sk => {
      const owned = s.skins[sk.id];
      const sel = this.armorySel?.cat === 'skin' && this.armorySel.id === sk.id;
      return `<button class="skin-card ${sel ? 'selected' : ''}" data-skin="${sk.id}"><b><span class="sw" style="background:${sk.swatch}"></span>${sk.name}</b>${owned ? (s.loadout.skin === sk.id ? 'EQUIPPED' : 'OWNED') : `<span class="cost">⌬ ${sk.cost}</span>`}</button>`;
    }).join('');
    this.renderArmoryPreview();
  }

  renderArmoryPreview() {
    const sel = this.armorySel; if (!sel) return;
    const s = this.game.save;
    let name = '', desc = '', stats = {}, owned = false, cost = 0, equipped = false;
    if (sel.cat === 'weapon') {
      const w = getWeapon(sel.id); name = w.name; desc = w.desc; stats = { DAMAGE: w.stats.damage, VELOCITY: w.stats.velocity, CONTROL: w.stats.control, STEALTH: w.stats.stealth };
      owned = !!s.weapons[w.id]; cost = w.cost; equipped = s.loadout.weapon === w.id;
    } else if (sel.cat === 'scope') {
      const sc = getScope(sel.id); name = sc.name; desc = sc.desc; stats = { MAGNIFICATION: sc.mag / 12, EYE_RELIEF: 1 - sc.mag / 16, FIELD_OF_VIEW: clamp(1.2 - sc.mag / 14, .2, 1) };
      owned = !!s.scopes[sc.id]; cost = sc.cost; equipped = s.loadout.scope === sc.id;
    } else {
      const sk = getSkin(sel.id); name = sk.name; desc = 'Field-tested finish. Purely cosmetic — because a clean rifle is a state of mind.'; stats = { CONCEALMENT: sel.id === 'blackout' ? .9 : sel.id === 'arctic' ? .82 : .65, DURABILITY: .8, STYLE: .75 };
      owned = !!s.skins[sk.id]; cost = sk.cost; equipped = s.loadout.skin === sk.id;
    }
    $('armory-preview-name').textContent = name;
    $('armory-desc').textContent = desc;
    $('armory-stats').innerHTML = Object.entries(stats).map(([k, v]) => `<div class="sbar"><span>${k.replace('_', ' ')}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></div>`).join('');
    const w = getWeapon(s.loadout.weapon), sc = getScope(s.loadout.scope), sk = getSkin(s.loadout.skin);
    $('armory-loadout').textContent = `${w.short} · ${sc.mag.toFixed(1)}× · ${sk.name}`;
    const btn = $('armory-equip');
    btn.disabled = false;
    if (!owned) {
      btn.textContent = `BUY ⌬ ${cost}`;
      btn.disabled = s.credits < cost;
    } else if (equipped) btn.textContent = 'EQUIPPED';
    else btn.textContent = 'EQUIP';
  }

  armoryEquip() {
    const s = this.game.save, sel = this.armorySel;
    if (!sel) return;
    const group = sel.cat === 'weapon' ? s.weapons : sel.cat === 'scope' ? s.scopes : s.skins;
    const defs = sel.cat === 'weapon' ? WEAPONS : sel.cat === 'scope' ? SCOPES : SKINS;
    const def = defs[sel.id];
    if (!group[sel.id]) {
      if (s.credits < def.cost) { this.toast('INSUFFICIENT CREDITS'); return; }
      s.credits -= def.cost; group[sel.id] = true;
      this.toast(`PURCHASED <b>${def.name || def.id.toUpperCase()}</b>`);
    }
    if (sel.cat === 'weapon') s.loadout.weapon = sel.id;
    if (sel.cat === 'scope') s.loadout.scope = sel.id;
    if (sel.cat === 'skin') s.loadout.skin = sel.id;
    this.game.persist();
    this.renderArmory();
    this.refreshMenu();
  }

  // ── settings ─────────────────────────────────────────
  refreshSettings() {
    const st = this.game.save.settings;
    const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
    setVal('set-sens', st.sensitivity); $('out-sens').textContent = Number(st.sensitivity).toFixed(2);
    setVal('set-scope-sens', st.scopeSensitivity); $('out-scope-sens').textContent = Number(st.scopeSensitivity).toFixed(2);
    setVal('set-volume', st.volume); $('out-volume').textContent = Math.round(st.volume * 100);
    setVal('set-scale', st.renderScale); $('out-scale').textContent = Number(st.renderScale).toFixed(2);
    $('set-invert').checked = !!st.invertY;
    $('set-toggle-aim').checked = !!st.toggleAim;
    $('set-killcam').checked = !!st.killcam;
    $('set-shadows').checked = !!st.shadows;
    $('set-grain').checked = st.grain !== false;
    document.querySelectorAll('#quality-grid button').forEach(b => b.classList.toggle('selected', b.dataset.quality === st.quality));
    $('settings-reset').textContent = 'RESET PROGRESS';
    this.resetArmed = false;
  }
  setQuality(q) {
    this.game.save.settings.quality = q;
    this.game.applySettings();
    this.game.persist();
    document.querySelectorAll('#quality-grid button').forEach(b => b.classList.toggle('selected', b.dataset.quality === q));
  }

  // ── debrief / failed ─────────────────────────────────
  showDebrief(res) {
    $('debrief-name').textContent = res.missionName;
    $('debrief-score').textContent = String(res.score).padStart(5, '0');
    $('debrief-stars').textContent = '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars);
    $('db-kills').textContent = res.kills;
    $('db-hs').textContent = res.headshots;
    $('db-acc').textContent = `${res.accuracy}%`;
    $('db-long').textContent = `${Math.round(res.longest)} m`;
    $('db-time').textContent = formatTime(res.time);
    $('db-stealth').textContent = res.stealth ? 'GHOST' : 'LOUD';
    $('db-xp').textContent = `+${res.xp} XP`;
    $('db-credits').textContent = `+${res.credits} ⌬`;
    $('db-xp-fill').style.width = `${clamp((xpIntoLevel(this.game.save.xp) / XP_LEVEL) * 100, 0, 100)}%`;
    const next = MISSIONS.find(m => m.id === res.missionId + 1);
    const nextBtn = $('btn-debrief-next');
    if (next) { nextBtn.classList.remove('hidden'); nextBtn.textContent = `NEXT OPERATION →`; nextBtn.dataset.next = next.id; }
    else nextBtn.classList.add('hidden');
    this.showPanel('debrief');
    this.showHUD(false); $('scope')?.classList.add('hidden'); $('touch-controls')?.classList.add('hidden');
  }
  showFailed(reason) {
    $('fail-reason').textContent = reason;
    this.showPanel('failed');
    this.showHUD(false); $('scope')?.classList.add('hidden'); $('touch-controls')?.classList.add('hidden');
  }

  // ── HUD ──────────────────────────────────────────────
  showHUD(on) {
    $('hud')?.classList.toggle('hidden', !on);
    $('pause-btn-mobile')?.classList.toggle('hidden', !on);
    if (on && this.game.input?.isTouch) this.game.input.setTouchVisible(true);
  }
  showScope(on) {
    $('scope')?.classList.toggle('hidden', !on);
    $('crosshair')?.classList.toggle('scoped', on);
    if (on) $('scope')?.classList.remove('hidden');
  }

  setMission(mission) {
    $('hud-mission-name').textContent = mission.name;
    $('weather-icon').textContent = mission.weather === 'rain' ? '☂' : mission.weather === 'snow' ? '❄' : mission.timeKey === 'night' ? '☾' : '☀';
    $('weather-label').textContent = mission.weatherLabel;
    $('time-label').textContent = mission.time;
    this.objSignature = '';
    this.buildCompass();
    $('sprint-hint').style.opacity = '1';
  }

  buildCompass() {
    const strip = $('compass-strip'); if (!strip) return;
    const ticks = [];
    for (let d = 0; d <= 720; d += 15) {
      const major = d % 90 === 0;
      const label = d % 360 === 0 ? 'N' : d % 360 === 90 ? 'E' : d % 360 === 180 ? 'S' : d % 360 === 270 ? 'W' : d % 30 === 0 ? String((d % 360)).padStart(3, '0') : '';
      ticks.push(`<div class="comp-tick ${major ? 'major' : ''}">${label}</div>`);
    }
    strip.innerHTML = ticks.join('');
    this.compassBuilt = true;
  }

  updateHUD(dt, data) {
    if (!this.compassBuilt) this.buildCompass();
    const p = this.game.player, mission = this.game.mission;
    if (!p || !mission) return;
    const now = performance.now();
    const bearing = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
    $('compass-strip').style.transform = `translateX(${-bearing * 2}px)`;
    $('compass-bearing').textContent = `${String(Math.round(bearing)).padStart(3, '0')}°`;
    // objective
    const obj = this.game.currentObjectivePoint();
    if (obj) {
      const dx = obj.x - p.pos.x, dz = obj.z - p.pos.z;
      const objBearing = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
      let rel = objBearing - bearing;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      const dist = Math.round(Math.hypot(dx, dz));
      $('objective-distance').textContent = `${dist} m`;
      const arrow = $('objective-arrow');
      if (arrow) {
        arrow.style.transform = `rotate(${rel}deg)`;
        arrow.textContent = '▲';
      }
      let marker = document.getElementById('compass-obj-marker');
      if (!marker) {
        marker = document.createElement('div');
        marker.id = 'compass-obj-marker';
        marker.style.cssText = 'position:absolute;top:2px;left:50%;width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid #f0a62c;transform:translateX(-50%);pointer-events:none;';
        $('compass').appendChild(marker);
      }
      const width = $('compass').clientWidth || 400;
      const x = clamp(width / 2 + rel * 2, 12, width - 12);
      marker.style.left = `${x}px`;
      marker.style.opacity = Math.abs(rel) < 100 ? '1' : '.25';
    }
    // timer
    $('mission-timer').textContent = formatTime(this.game.missionTime);
    // objectives
    const sig = this.game.objectives.map(o => `${o.done ? 1 : 0}${o.current || 0}${o.id}`).join('|');
    if (sig !== this.objSignature) {
      this.objSignature = sig;
      $('objective-list').innerHTML = this.game.objectives.map(o => {
        const cur = o.def.count ? ` ${Math.min(o.current || 0, o.def.count)}/${o.def.count}` : '';
        return `<div class="obj-row ${o.done ? 'done' : this.game.activeObjectiveId === o.id ? 'active' : ''}"><span class="box">${o.done ? '✓' : ''}</span><span>${o.def.label}${cur}</span></div>`;
      }).join('');
    }
    // vitals
    $('health-fill').style.width = `${p.health}%`;
    $('health-num').textContent = Math.ceil(p.health);
    $('breath-fill').style.width = `${p.breath}%`;
    $('stance-label').textContent = p.crouched ? 'CROUCH' : p.sprinting ? 'SPRINT' : 'STAND';
    $('ammo-mag').textContent = pad(p.ammo);
    $('ammo-reserve').textContent = pad(p.reserve);
    $('weapon-type').textContent = p.weapon.type;
    $('hud-weapon-name').textContent = p.weapon.name;
    $('fire-mode').textContent = p.weapon.fireMode;
    $('scope-label').textContent = `${p.zoomMag.toFixed(1)}×`;
    $('zero-range').textContent = this.game.zeroRange;
    $('fps-chip').textContent = `${data.fps || 60} FPS`;
    // wind
    const w = mission.wind;
    const windBearing = ((Math.atan2(Math.cos(w.angle * Math.PI / 180), -Math.sin(w.angle * Math.PI / 180)) * 180 / Math.PI) % 360 + 360) % 360;
    $('wind-arrow').textContent = '↑';
    $('wind-arrow').style.transform = `rotate(${windBearing - bearing}deg)`;
    $('wind-value').textContent = `${w.speed.toFixed(1)} m/s`;
    // detection
    const d = this.game.detection;
    const alert = this.game.alarm;
    const det = $('detection');
    det.classList.toggle('visible', d > .03 || alert);
    det.classList.toggle('alert', alert);
    $('detection-fill').style.width = `${clamp(alert ? 100 : d * 100, 0, 100)}%`;
    $('detection-label').textContent = alert ? 'SPOTTED — BREAK CONTACT' : d > .6 ? 'DETECTING…' : d > .1 ? 'SUSPICIOUS' : 'UNDETECTED';
    // interact
    const ip = $('interact-prompt');
    if (this.game.interactPrompt) {
      ip.classList.remove('hidden');
      $('interact-text').textContent = this.game.interactPrompt;
      const key = ip.querySelector('.key');
      if (key) key.textContent = this.game.input?.isTouch ? 'USE' : 'E';
    } else ip.classList.add('hidden');
    // scope
    if (p.scoped) {
      $('scope-mag').textContent = `${p.zoomMag.toFixed(1)}×`;
      $('scope-range').textContent = data.range ? `${data.range} m` : '--- m';
      $('scope-wind').textContent = `${w.speed.toFixed(1)} m/s ${windDirLabel(w.angle)}`;
      $('scope-zero').textContent = `${this.game.zeroRange} m`;
      $('scope-breath-fill').style.width = `${p.breath}%`;
      $('scope-breath-fill').style.background = p.breath < 25 ? '#d74834' : '#a7d4cf';
    }
    // sprint hint fade after taking a few steps
    if (p.moving) {
      const hint = $('sprint-hint');
      if (hint) hint.style.opacity = '0';
    }
  }

  scopeBump() {
    const s = $('scope'); if (!s) return;
    s.classList.remove('bump');
    void s.offsetWidth;
    s.classList.add('bump');
  }

  hitmarker(head = false, kill = false) {
    const el = $('hitmarker');
    el.classList.remove('show', 'kill');
    void el.offsetWidth;
    el.classList.add('show');
    if (kill || head) el.classList.add('kill');
    clearTimeout(this.hitTimer);
    this.hitTimer = setTimeout(() => el.classList.remove('show', 'kill'), 220);
  }

  hitInfo(text) {
    const el = $('hit-info');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.hitInfoTimer);
    this.hitInfoTimer = setTimeout(() => el.classList.remove('show'), 1200);
  }

  killfeed(text) {
    const host = $('killfeed'); if (!host) return;
    const d = document.createElement('div');
    d.className = 'kill-entry';
    d.innerHTML = text;
    host.prepend(d);
    while (host.children.length > 5) host.lastChild.remove();
    setTimeout(() => d.remove(), 6000);
  }

  toast(text, ms = 2400) {
    const t = $('toast');
    t.innerHTML = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  showKillcam(on) {
    $('killcam')?.classList.toggle('hidden', !on);
    if (on) $('toast')?.classList.remove('show');
    this.killcamOn = on;
    if (on) {
      $('hud')?.classList.add('hidden');
      $('scope')?.classList.add('hidden');
      $('touch-controls')?.classList.add('hidden');
      $('killcam-callout').classList.remove('show');
    } else {
      $('hud')?.classList.remove('hidden');
      if (this.game.player?.scoped) $('scope')?.classList.remove('hidden');
      if (this.game.input?.isTouch) $('touch-controls')?.classList.remove('hidden');
    }
  }

  killcamStart(distance) {
    $('killcam-distance').textContent = `${Math.round(distance)} m`;
    $('killcam-callout').classList.remove('show');
    $('killcam-tag').style.opacity = '1';
  }

  killcamImpact(result, distance, head) {
    const el = $('killcam-callout');
    let main = head ? 'HEADSHOT' : result?.killed ? 'TARGET DOWN' : 'IMPACT';
    el.innerHTML = `${main}<small>${Math.round(distance)} METRES · ${Math.round((distance / 343) * 1000)} MS FLIGHT</small>`;
    el.classList.add('show');
    $('killcam-flash').classList.remove('flash');
    void $('killcam-flash').offsetWidth;
    $('killcam-flash').classList.add('flash');
    $('killcam-distance').textContent = `${Math.round(distance)} m`;
  }

  killcamEnd() {
    this.showKillcam(false);
  }
}

function windDirLabel(angle) {
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  return dirs[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}
