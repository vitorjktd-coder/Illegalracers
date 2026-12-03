export const WEAPONS = {
  m24: {
    id: 'm24', name: 'M24 CARBINE', short: 'M24', type: 'BOLT-ACTION', variant: '7.62 × 51 mm',
    damage: 110, muzzle: 790, magSize: 5, reserveMax: 25, boltTime: 1.05, reloadTime: 2.75,
    fireMode: 'BOLT', spread: 0.0011, recoil: 2.2, weight: 1.0, cost: 0, unlock: 1,
    desc: 'The workhorse of the division. Balanced, dependable, and brutally accurate in trained hands.',
    stats: { damage: .62, velocity: .55, control: .68, stealth: .6 }
  },
  svd: {
    id: 'svd', name: 'SVD DRAGUNOV', short: 'SVD', type: 'SEMI-AUTO', variant: '7.62 × 54R',
    damage: 78, muzzle: 830, magSize: 10, reserveMax: 30, boltTime: 0.28, reloadTime: 2.5,
    fireMode: 'SEMI', spread: 0.0018, recoil: 1.55, weight: 0.85, cost: 900, unlock: 1,
    desc: 'Fast-follow-up designated marksman rifle. Sacrifices stopping power for rapid target engagement.',
    stats: { damage: .44, velocity: .66, control: .78, stealth: .48 }
  },
  awm: {
    id: 'awm', name: 'AWM .338', short: 'AWM', type: 'BOLT-ACTION', variant: '.338 Lapua Magnum',
    damage: 165, muzzle: 915, magSize: 5, reserveMax: 20, boltTime: 1.32, reloadTime: 3.35,
    fireMode: 'BOLT', spread: 0.0007, recoil: 3.2, weight: 1.35, cost: 1800, unlock: 3,
    desc: 'Extreme-range anti-materiel platform. Heavy recoil, devastating terminal effect, almost no drop.',
    stats: { damage: .94, velocity: .86, control: .42, stealth: .52 }
  }
};

export const SCOPES = {
  x4: { id: 'x4', name: '4.0× MARKSMAN', mag: 4, cost: 0, unlock: 1, desc: 'Wide field of view. Best for moving targets and close overwatch.' },
  x6: { id: 'x6', name: '6.0× RECON', mag: 6, cost: 300, unlock: 1, desc: 'The division standard. Clear mid-range picture with generous eye relief.' },
  x8: { id: 'x8', name: '8.0× PRECISION', mag: 8, cost: 650, unlock: 2, desc: 'Long-range glass with fine mil reticle. Ideal for static sentries.' },
  x12: { id: 'x12', name: '12.0× EXTREME', mag: 12, cost: 1200, unlock: 3, desc: 'Ultra-magnification optic for mountain shots. Narrow field, unforgiving.' }
};

export const SKINS = {
  woodland: { id: 'woodland', name: 'WOODLAND', cost: 0, color: 0x4b5340, metal: 0x22251f, accent: 0x7d7e54, swatch: '#5c6650' },
  blackout: { id: 'blackout', name: 'BLACKOUT', cost: 250, color: 0x1b1d1c, metal: 0x111212, accent: 0x464a44, swatch: '#1c1e1d' },
  desert: { id: 'desert', name: 'SANDSTORM', cost: 350, color: 0x8b7a56, metal: 0x4a4031, accent: 0xb3a375, swatch: '#99855d' },
  arctic: { id: 'arctic', name: 'WHITEOUT', cost: 500, color: 0xb9beb2, metal: 0x5b615c, accent: 0xdde1d6, swatch: '#c8ccc2' }
};

export const MISSION_REWARDS = { base: 300, perKill: 15, perHeadshot: 20, stealthBonus: 200 };

export const MISSIONS = [
  {
    id: 1, operation: 'OPERATION 01', name: 'ASHES OF KALINOV', location: 'KALINOV VILLAGE',
    time: '14:30', timeKey: 'day', weather: 'clear', threat: 'MODERATE', difficulty: 1,
    weatherLabel: 'CLEAR', wind: { speed: 2.3, angle: 62 },
    desc: 'Colonel Varga has turned the village of Kalinov into a staging ground for arms trafficking. He rarely leaves the square. Insert from the southern ridge, confirm the target, cut the village radio, and vanish before the garrison can organize.',
    spawn: { x: 6, z: 108, yaw: 0.53, pitch: -0.03 },
    extraction: { x: -108, z: -66, radius: 11, label: 'NORTH RIDGE EXFIL' },
    objectives: [
      { id: 'varga', type: 'eliminate', targetId: 'varga', label: 'Eliminate Colonel Varga' },
      { id: 'radio', type: 'destroy', tag: 'radio', count: 1, label: 'Destroy the village radio' },
      { id: 'exfil', type: 'reach', label: 'Reach the north ridge exfil' }
    ],
    enemies: [
      { id: 'varga', role: 'commander', target: true, name: 'COL. VARGA', pos: [-52, 9], patrol: [[-52, 9], [-58, 16], [-42, 15], [-45, 5]], speed: 1.15 },
      { role: 'guard', pos: [-37, 4], patrol: [[-37, 4], [-27, 9], [-30, 21], [-41, 18]] },
      { role: 'guard', pos: [-63, -3], patrol: [[-63, -3], [-70, 8], [-67, 20], [-59, 12]] },
      { role: 'guard', pos: [-43, -6], patrol: [[-43, -6], [-50, -13], [-62, -10], [-55, -1]] },
      { role: 'guard', pos: [-71, 29], patrol: [[-71, 29], [-66, 37], [-58, 31], [-64, 24]] },
      { role: 'guard', pos: [-29, 28], patrol: [[-29, 28], [-21, 36], [-25, 46], [-36, 38]] },
      { role: 'guard', pos: [18, 26], patrol: [[18, 26], [31, 17], [38, 30], [21, 38]] },
      { role: 'guard', pos: [-8, 61], patrol: [[-8, 61], [7, 57], [14, 70], [-3, 75]] },
      { role: 'guard', pos: [-87, 8], patrol: [[-87, 8], [-81, 22], [-92, 31], [-98, 16]] },
      { role: 'guard', pos: [-50, 42], patrol: [[-50, 42], [-39, 49], [-48, 56], [-59, 47]] }
    ],
    intel: [[-58, -10], [-35, 18], [-83, 26]]
  },
  {
    id: 2, operation: 'OPERATION 02', name: 'NIGHT WATCH', location: 'KROVY MILITARY BASE',
    time: '01:40', timeKey: 'night', weather: 'rain', threat: 'HIGH', difficulty: 2,
    weatherLabel: 'HEAVY RAIN', wind: { speed: 5.8, angle: 118 },
    desc: 'A fuel depot at the Krovy base is supplying Varga\'s remaining cell. Infiltrate under cover of the storm, rupture all three fuel cells, and eliminate the base operations officer before exfiltrating east. Rain will mask your sound — use it.',
    spawn: { x: 28, z: 32, yaw: -0.4, pitch: -0.03 },
    extraction: { x: 108, z: 38, radius: 11, label: 'EAST RIDGE EXFIL' },
    objectives: [
      { id: 'fuel', type: 'destroy', tag: 'fuel', count: 3, label: 'Rupture the 3 fuel cells' },
      { id: 'officer', type: 'eliminate', targetId: 'officer', label: 'Eliminate the operations officer' },
      { id: 'exfil', type: 'reach', label: 'Reach the east ridge exfil' }
    ],
    enemies: [
      { id: 'officer', role: 'officer', target: true, name: 'MAJ. ORLOV', pos: [54, -19], patrol: [[54, -19], [63, -14], [50, -10], [44, -17]], speed: 1.1 },
      { role: 'guard', pos: [38, -36], patrol: [[38, -36], [45, -44], [34, -50], [28, -41]] },
      { role: 'guard', pos: [68, -38], patrol: [[68, -38], [78, -43], [82, -34], [71, -30]] },
      { role: 'guard', pos: [30, -22], patrol: [[30, -22], [41, -26], [38, -12], [27, -14]] },
      { role: 'guard', pos: [80, -18], patrol: [[80, -18], [86, -27], [76, -30], [70, -21]] },
      { role: 'guard', pos: [55, -3], patrol: [[55, -3], [64, -2], [58, 8], [48, 3]] },
      { role: 'sniper', pos: [79, -51], stationary: true, tower: true },
      { role: 'sniper', pos: [29, -51], stationary: true, tower: true },
      { role: 'guard', pos: [44, -10], patrol: [[44, -10], [55, -9], [62, -10], [53, -12]] },
      { role: 'guard', pos: [24, -54], patrol: [[24, -54], [34, -58], [40, -50], [29, -45]] },
      { role: 'guard', pos: [66, -53], patrol: [[66, -53], [71, -60], [61, -62], [56, -55]] },
      { role: 'guard', pos: [87, -40], patrol: [[87, -40], [91, -32], [83, -26], [78, -34]] }
    ],
    intel: [[36, -40], [82, -22], [50, -8]]
  },
  {
    id: 3, operation: 'OPERATION 03', name: 'WHITEOUT', location: 'VOSK MOUNTAIN PASS',
    time: '06:10', timeKey: 'dawn', weather: 'snow', threat: 'SEVERE', difficulty: 3,
    weatherLabel: 'BLIZZARD', wind: { speed: 8.2, angle: -38 },
    desc: 'The last Varga loyalists are pulling back through the Vosk Pass with stolen intelligence. A hunter team is sweeping the treeline and an enemy marksman holds the eastern watchtower. Clear six hunters, eliminate the marksman, then break contact through the southern draw.',
    spawn: { x: -112, z: -18, yaw: -2.29, pitch: -0.01 },
    extraction: { x: 108, z: 72, radius: 12, label: 'SOUTHERN DRAW EXFIL' },
    objectives: [
      { id: 'hunters', type: 'eliminateCount', count: 6, role: 'guard', label: 'Eliminate 6 hunter patrols' },
      { id: 'marksman', type: 'eliminate', targetId: 'marksman', label: 'Eliminate the tower marksman' },
      { id: 'exfil', type: 'reach', label: 'Reach the southern draw exfil' }
    ],
    enemies: [
      { id: 'marksman', role: 'sniper', target: true, name: 'TOWER MARKSMAN', pos: [79, -51], stationary: true, tower: true },
      { role: 'guard', pos: [-78, 12], patrol: [[-78, 12], [-68, 22], [-77, 32], [-88, 21]] },
      { role: 'guard', pos: [-52, 42], patrol: [[-52, 42], [-41, 51], [-51, 60], [-63, 50]] },
      { role: 'guard', pos: [-30, 10], patrol: [[-30, 10], [-20, 20], [-31, 27], [-41, 17]] },
      { role: 'guard', pos: [8, 26], patrol: [[8, 26], [19, 34], [10, 44], [-1, 35]] },
      { role: 'guard', pos: [30, 52], patrol: [[30, 52], [42, 58], [36, 68], [23, 61]] },
      { role: 'guard', pos: [58, 24], patrol: [[58, 24], [70, 30], [64, 41], [51, 34]] },
      { role: 'guard', pos: [36, -2], patrol: [[36, -2], [47, 4], [41, 14], [30, 8]] },
      { role: 'guard', pos: [-10, -31], patrol: [[-10, -31], [2, -24], [9, -35], [-2, -42]] },
      { role: 'guard', pos: [20, -20], patrol: [[20, -20], [31, -27], [25, -38], [13, -30]] },
      { role: 'guard', pos: [88, 6], patrol: [[88, 6], [96, 16], [86, 25], [78, 13]] },
      { role: 'guard', pos: [61, 58], patrol: [[61, 58], [70, 68], [58, 76], [49, 65]] },
      { role: 'guard', pos: [52, -51], patrol: [[52, -51], [60, -58], [49, -63], [42, -55]] },
      { role: 'guard', pos: [66, -44], patrol: [[66, -44], [72, -35], [62, -32], [56, -40]] }
    ],
    intel: [[-64, 25], [38, 58], [72, -8]]
  }
];

export const DEFAULT_SAVE = {
  version: 1,
  xp: 0, credits: 500,
  weapons: { m24: true, svd: false, awm: false },
  scopes: { x4: true, x6: false, x8: false, x12: false },
  skins: { woodland: true, blackout: false, desert: false, arctic: false },
  loadout: { weapon: 'm24', scope: 'x4', skin: 'woodland' },
  missions: {},
  stats: { kills: 0, headshots: 0, shots: 0, hits: 0, longest: 0, missions: 0 },
  settings: {
    sensitivity: 1.0, scopeSensitivity: 0.55, invertY: false, toggleAim: true,
    volume: 0.7, killcam: true, quality: 'high', renderScale: 1.0, shadows: true, grain: true
  }
};

export const XP_LEVEL = 1200;
export function levelFromXp(xp) { return 1 + Math.floor(xp / XP_LEVEL); }
export function xpIntoLevel(xp) { return xp % XP_LEVEL; }

export function getMission(id) { return MISSIONS.find(m => m.id === Number(id)); }
export function getWeapon(id) { return WEAPONS[id] || WEAPONS.m24; }
export function getScope(id) { return SCOPES[id] || SCOPES.x4; }
export function getSkin(id) { return SKINS[id] || SKINS.woodland; }
