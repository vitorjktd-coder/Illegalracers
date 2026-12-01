import * as THREE from '../assets/three.module.min.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  boxAt, colorize, mergeGeoms, makeWheelGeometry, makeBlobShadowTexture,
  glowTexture, makeCanvasTexture, clamp
} from './utils.js';

export const CARS = [
  {
    id: 'r34',
    make: 'NISSAN',
    name: 'SKYLINE GT-R R34',
    short: 'SKYLINE R34',
    subtitle: 'RB26DETT // ATTESA E-TS',
    class: 'AWD GODZILLA',
    year: 2002,
    color: 0x1f5cff,
    colorCss: '#2b6cff',
    rim: 0xb9c4d4,
    underglow: 0x2f7dff,
    accent: 0x74b7ff,
    style: {
      length: 4.58, width: 1.86, bodyTop: 1.06, roof: 1.48, cabinFront: -0.66, cabinRear: 1.55,
      wheelBase: 2.66, wheelRadius: .38, spoiler: 'gt', headlight: 'square', taillight: 'quad', roadster: false
    },
    stats: { accel: 8.7, topSpeed: 302, grip: 9.4, drift: 7.6, brake: 8.8, weight: 1560 },
    hp: 276,
    torque: 392,
    drive: 'AWD',
    engine: {
      label: '2.6L TWIN-TURBO I6', redline: 7800, gears: 6, profile: 'rb26',
      turbo: true, supercharger: false, cylinders: 6,
      sound: { base: 1.0, grit: .42, rasp: .22, turbo: .9, whine: .1, shiftPop: .8 }
    },
    desc: 'Twin-turbo legend. Launch hard, grip harder.'
  },
  {
    id: 'rx7',
    make: 'MAZDA',
    name: 'RX-7 FD3S',
    short: 'RX-7 FD',
    subtitle: '13B-REW // ROTARY POWER',
    class: 'ROTARY DRIFTER',
    year: 1999,
    color: 0xe8edf3,
    colorCss: '#e8edf3',
    rim: 0x3a3f49,
    underglow: 0xffa62b,
    accent: 0xffdf78,
    style: {
      length: 4.32, width: 1.78, bodyTop: 1.0, roof: 1.34, cabinFront: -0.62, cabinRear: 1.42,
      wheelBase: 2.42, wheelRadius: .36, spoiler: 'rx7', headlight: 'popup', taillight: 'bar', roadster: false
    },
    stats: { accel: 9.2, topSpeed: 294, grip: 8.2, drift: 10.3, brake: 8.3, weight: 1270 },
    hp: 276,
    torque: 314,
    drive: 'RWD',
    engine: {
      label: '1.3L TWIN-ROTOR TURBO', redline: 8200, gears: 5, profile: '13b',
      turbo: true, supercharger: false, cylinders: 2,
      sound: { base: 1.42, grit: .5, rasp: .55, turbo: 1.0, whine: .15, shiftPop: 1.0 }
    },
    desc: 'Featherweight rotary. The rear end is always talking.'
  },
  {
    id: 'supra',
    make: 'TOYOTA',
    name: 'SUPRA MK4',
    short: 'SUPRA MK4',
    subtitle: '2JZ-GTE // BIG SINGLE TURBO',
    class: 'TOP SPEED KING',
    year: 1997,
    color: 0xd42f1f,
    colorCss: '#d42f1f',
    rim: 0x3a3f49,
    underglow: 0xff6b2a,
    accent: 0xffb37a,
    style: {
      length: 4.52, width: 1.88, bodyTop: 1.1, roof: 1.44, cabinFront: -0.7, cabinRear: 1.48,
      wheelBase: 2.55, wheelRadius: .38, spoiler: 'supra', headlight: 'round', taillight: 'roundbar', roadster: false
    },
    stats: { accel: 8.2, topSpeed: 332, grip: 8.6, drift: 8.7, brake: 8.1, weight: 1610 },
    hp: 326,
    torque: 441,
    drive: 'RWD',
    engine: {
      label: '3.0L 2JZ-GTE SINGLE TURBO', redline: 7300, gears: 6, profile: '2jz',
      turbo: true, supercharger: false, cylinders: 6,
      sound: { base: .84, grit: .5, rasp: .2, turbo: 1.0, whine: .1, shiftPop: .9 }
    },
    desc: 'The long-legged highway monster. Owns the top end.'
  },
  {
    id: 's2000',
    make: 'HONDA',
    name: 'S2000',
    short: 'S2000',
    subtitle: 'F20C // VTEC + SUPERCHARGER',
    class: 'CORNER ASSASSIN',
    year: 2004,
    color: 0x1a2aa8,
    colorCss: '#2739d8',
    rim: 0x2b3038,
    underglow: 0x2f6dff,
    accent: 0x8fbaff,
    style: {
      length: 4.12, width: 1.76, bodyTop: .99, roof: 1.31, cabinFront: -.48, cabinRear: 1.32,
      wheelBase: 2.4, wheelRadius: .36, spoiler: 'lip', headlight: 'slim', taillight: 'slimbar', roadster: true
    },
    stats: { accel: 8.5, topSpeed: 288, grip: 9.8, drift: 9.3, brake: 9.2, weight: 1250 },
    hp: 318,
    torque: 279,
    drive: 'RWD',
    engine: {
      label: '2.2L F22C SUPERCHARGED I4', redline: 9000, gears: 6, profile: 'f20',
      turbo: false, supercharger: true, cylinders: 4,
      sound: { base: 1.18, grit: .28, rasp: .38, turbo: 0, whine: 1.0, shiftPop: .7 }
    },
    desc: '9,000 RPM, supercharger scream, surgical steering.'
  }
];

export const getCar = id => CARS.find(c => c.id === id) || CARS[0];

// Free, mobile-friendly low-poly vehicles from Sketchfab. All four are CC BY 4.0;
// the full metadata lives beside each GLB in <name>.glb.attribution.json.
const MODEL_CONFIGS = {
  r34: {
    file: 'r34.glb', rotY: -Math.PI / 2, remove: [],
    wheelGroups: [{ match: /wheelsfront/i, front: true }, { match: /wheelsback/i, front: false }]
  },
  supra: {
    file: 'supra.glb', rotY: Math.PI, remove: [],
    wheelGroups: [{ match: /front[_ ]weels/i, front: true }, { match: /rear[_ ]weels/i, front: false }]
  },
  rx7: {
    file: 'rx7.glb', rotY: -Math.PI / 2, remove: [/^Floor$/],
    wheelGroups: []
  },
  s2000: {
    file: 's2000.glb', rotY: Math.PI, remove: [],
    wheelGroups: [{ match: /^Plane\.?00[13]$/, front: true }, { match: /^Plane\.?00[24]$/, front: false }]
  }
};

export const CAR_MODEL_CREDITS = [
  { id: 'r34', title: 'Low Poly Nissan Skyline R34', author: 'yokatann', url: 'https://sketchfab.com/3d-models/low-poly-nissan-skyline-r34-d8b4d2165c8240c8857258229b1e5c0f' },
  { id: 'supra', title: 'Low Poly Toyota Supra JZA80 Mark4 1994', author: 'IVA', url: 'https://sketchfab.com/3d-models/low-poly-toyota-supra-jza80-mark4-1994-faa54e0bf4df479a87e33e3434a306f2' },
  { id: 'rx7', title: 'Mazda RX7 Stylised', author: 'SheldonJ99', url: 'https://sketchfab.com/3d-models/mazda-rx7-stylised-898e9be8c8964f6298188a2901216e80' },
  { id: 's2000', title: 'Honda S2000 (Low Poly)', author: 'SentientSundae', url: 'https://sketchfab.com/3d-models/honda-s2000-low-poly-29ce79a6e6c04b0bbfe135ca5877b9bf' }
];

const modelCache = new Map();
let modelLoad = null;

function stripNodes(root, patterns) {
  if (!patterns?.length) return;
  const doomed = [];
  root.traverse(node => {
    if (node.name && patterns.some(re => re.test(node.name))) doomed.push(node);
  });
  for (const node of doomed) node.parent?.remove(node);
}

function prepareModel(gltf, def, cfg) {
  const root = gltf.scene;
  stripNodes(root, cfg.remove);
  root.updateMatrixWorld(true);

  const wheelGroups = [];
  if (cfg.wheelGroups.length) {
    root.traverse(node => {
      for (const spec of cfg.wheelGroups) {
        if (spec.match.test(node.name || '')) wheelGroups.push({ node, front: spec.front });
      }
    });
  }

  // Point the car down -Z (the game's forward direction), scale it to the
  // authored car length, then sit it on the road plane.
  const wrapper = new THREE.Group();
  wrapper.rotation.y = cfg.rotY;
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrapper);
  const size = box.getSize(new THREE.Vector3());
  const scale = def.style.length / Math.max(size.z, 0.001);
  wrapper.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  box.setFromObject(wrapper);
  const center = box.getCenter(new THREE.Vector3());
  wrapper.position.set(-center.x, -box.min.y, -center.z);
  wrapper.updateMatrixWorld(true);

  const template = new THREE.Group();
  template.add(wrapper);
  template.updateMatrixWorld(true);

  // Re-parent each wheel group into a pivot at its axle centre. This keeps the
  // authored wheel/rim geometry but lets us spin and steer it in car space.
  const wheels = [];
  for (const { node, front } of wheelGroups) {
    // Some exports bake the wheel offset into the geometry, so use the group's
    // bounding-box centre rather than its node origin as the axle pivot.
    const groupBox = new THREE.Box3().setFromObject(node);
    const groupSize = groupBox.getSize(new THREE.Vector3());
    const worldPos = groupBox.getCenter(new THREE.Vector3());
    const localPos = template.worldToLocal(worldPos.clone());
    const steer = new THREE.Group();
    steer.name = 'CAR_WHEEL_STEER';
    steer.position.copy(localPos);
    steer.userData.front = front;
    // Some models merge both wheels of an axle into one mesh. Spinning that
    // group still works, but steering it would rotate the whole axle.
    steer.userData.mergedAxle = groupSize.x > .6;
    template.add(steer);
    const spin = new THREE.Group();
    spin.name = 'CAR_WHEEL_SPIN';
    steer.add(spin);
    spin.attach(node);
    wheels.push({ steer, spin, front });
  }
  template.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(template);
  const finalSize = finalBox.getSize(new THREE.Vector3());
  const L = finalSize.z;
  const W = finalSize.x;

  template.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = false;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1, .9);
      if (mat.transparent) {
        mat.depthWrite = false;
        mat.alphaTest = Math.max(mat.alphaTest || 0, .02);
      }
    }
  });

  return { template, wheels, length: L, width: W };
}

export function preloadCarModels(onProgress) {
  if (modelLoad) return modelLoad;
  const loader = new GLTFLoader();
  let done = 0;
  modelLoad = Promise.all(CARS.map(async def => {
    const cfg = MODEL_CONFIGS[def.id];
    if (!cfg) return;
    try {
      const url = new URL(`../assets/models/${cfg.file}`, import.meta.url).href;
      const gltf = await loader.loadAsync(url);
      modelCache.set(def.id, prepareModel(gltf, def, cfg));
    } catch (error) {
      console.warn(`Car model ${def.id} failed to load; using procedural fallback.`, error);
    } finally {
      done++;
      onProgress?.(done, CARS.length);
    }
  })).catch(error => {
    console.warn('Car model preload failed; using procedural fallback.', error);
  });
  return modelLoad;
}

const matCache = new Map();
function paintMat(color) {
  const key = `paint-${color}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({
    color, metalness: .78, roughness: .26, envMapIntensity: 1.45
  }));
  return matCache.get(key);
}
function glassMat() {
  if (!matCache.has('glass')) matCache.set('glass', new THREE.MeshStandardMaterial({
    color: 0x08131f, metalness: .92, roughness: .08, transparent: true, opacity: .9,
    envMapIntensity: 2.2, side: THREE.DoubleSide
  }));
  return matCache.get('glass');
}
function carbonMat() {
  if (!matCache.has('carbon')) matCache.set('carbon', new THREE.MeshStandardMaterial({
    color: 0x0b0d11, metalness: .32, roughness: .58
  }));
  return matCache.get('carbon');
}
function chromeMat() {
  if (!matCache.has('chrome')) matCache.set('chrome', new THREE.MeshStandardMaterial({
    color: 0xd7dee8, metalness: .95, roughness: .16
  }));
  return matCache.get('chrome');
}
function rubberMat() {
  if (!matCache.has('rubber')) matCache.set('rubber', new THREE.MeshStandardMaterial({
    color: 0x08090b, roughness: .88
  }));
  return matCache.get('rubber');
}
function lightMat(color, intensity = 2.4) {
  const key = `light-${color}-${intensity}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, toneMapped: false
  }));
  return matCache.get(key);
}

function loftBody(style) {
  const L = style.length, W = style.width, top = style.bodyTop;
  const stations = [
    { t: 0.00, w: .72, y0: .34, y1: .58, y2: .67 },
    { t: 0.055, w: .91, y0: .30, y1: .68, y2: .79 },
    { t: 0.16, w: .985, y0: .285, y1: .77, y2: .88 },
    { t: 0.30, w: 1.0, y0: .285, y1: .84, y2: .94 },
    { t: 0.45, w: .995, y0: .285, y1: .89, y2: top },
    { t: 0.61, w: .99, y0: .285, y1: .91, y2: top },
    { t: 0.79, w: .965, y0: .30, y1: .88, y2: top * .985 },
    { t: 0.93, w: .90, y0: .34, y1: .80, y2: .91 },
    { t: 1.0, w: .76, y0: .39, y1: .66, y2: .79 }
  ];
  const verts = [], idx = [];
  const sectionCount = 6;
  for (const s of stations) {
    const z = -L / 2 + s.t * L;
    const w = s.w * W / 2;
    const tw = w * .79;
    const points = [
      [-w, s.y0], [-w, s.y1], [-tw, s.y2], [tw, s.y2], [w, s.y1], [w, s.y0]
    ];
    for (const p of points) verts.push(p[0], p[1], z);
  }
  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * sectionCount, b = (i + 1) * sectionCount;
    for (let j = 0; j < sectionCount; j++) {
      const j2 = (j + 1) % sectionCount;
      idx.push(a + j, b + j, b + j2, a + j, b + j2, a + j2);
    }
  }
  // end caps
  for (const [base, flip] of [[0, false], [(stations.length - 1) * sectionCount, true]]) {
    let cy = 0, cz = 0;
    for (let j = 0; j < sectionCount; j++) { cy += verts[(base + j) * 3 + 1]; cz += verts[(base + j) * 3 + 2]; }
    cy /= sectionCount; cz /= sectionCount;
    const ci = verts.length / 3;
    verts.push(0, cy, cz);
    for (let j = 0; j < sectionCount; j++) {
      const j2 = (j + 1) % sectionCount;
      if (flip) idx.push(ci, base + j2, base + j);
      else idx.push(ci, base + j, base + j2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function loftCabin(style) {
  const W = style.width, roof = style.roof, base = style.bodyTop - .02;
  const L = style.length;
  const front = style.cabinFront, rear = style.cabinRear;
  const stations = [
    { z: front, w: .56, yb: base, yt: base + .03 },
    { z: front + .22, w: .67, yb: base, yt: roof - .03 },
    { z: front + .55, w: .69, yb: base, yt: roof },
    { z: rear - .48, w: .66, yb: base, yt: roof - .01 },
    { z: rear - .12, w: .58, yb: base, yt: base + .16 },
    { z: rear, w: .50, yb: base, yt: base + .02 }
  ];
  const verts = [], idx = [];
  for (const s of stations) {
    const w = s.w * W / 2;
    verts.push(-w, s.yb, s.z, w, s.yb, s.z, -w * .9, s.yt, s.z, w * .9, s.yt, s.z);
  }
  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    idx.push(a, b, b + 1, a, b + 1, a + 1);       // bottom (closed)
    idx.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2); // top
    idx.push(a, b, b + 2, a, b + 2, a + 2);       // left
    idx.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1); // right
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function addWheel(car, geo, mat, x, y, z, front) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const wheel = new THREE.Mesh(geo, mat);
  wheel.rotation.x = 0;
  pivot.add(wheel);
  car.add(pivot);
  return { pivot, wheel, front };
}

function addGlowSprite(parent, x, y, z, color, scale, opacity = .9) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(x, y, z);
  sprite.scale.set(scale, scale, 1);
  parent.add(sprite);
  return sprite;
}

function createModelCar(def, opts, entry) {
  const group = new THREE.Group();
  const visual = new THREE.Group();
  group.add(visual);
  const L = entry.length, W = entry.width;

  const model = entry.template.clone(true);
  visual.add(model);

  const wheels = [];
  model.traverse(node => {
    if (node.name !== 'CAR_WHEEL_SPIN') return;
    const steer = node.parent;
    wheels.push({
      spin: node, steer, front: !!steer?.userData.front,
      merged: !!steer?.userData.mergedAxle
    });
  });

  const underMat = new THREE.MeshBasicMaterial({
    map: glowTexture(), color: def.underglow, transparent: true, opacity: opts.underglow === false ? 0 : .28,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.75, L * 1.08), underMat);
  under.rotation.x = -Math.PI / 2;
  under.position.y = .045;
  visual.add(under);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeBlobShadowTexture(), transparent: true, opacity: .62, depthWrite: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.28, L * 1.04), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .012;
  visual.add(shadow);

  const noseY = .64;
  const headGlowL = addGlowSprite(visual, -W * .31, noseY, -L / 2 - .07, 0xffe3ad, 1.25, .72);
  const headGlowR = addGlowSprite(visual, W * .31, noseY, -L / 2 - .07, 0xffe3ad, 1.25, .72);
  const tailGlow = addGlowSprite(visual, 0, .72, L / 2 + .08, 0xff1d3f, .9, .28);

  group.userData = {
    def, visual, wheels, headlights: null, taillights: null, tailMat: null, headMat: null,
    under, shadow, headGlowL, headGlowR, tailGlow, paint: null, brakeOn: false,
    length: L, width: W, modelCar: true
  };
  group.position.set(0, 0, 0);
  return group;
}

export function createCar(def, opts = {}) {
  const entry = modelCache.get(def.id);
  if (entry) {
    try {
      return createModelCar(def, opts, entry);
    } catch (error) {
      console.warn(`Model car ${def.id} failed; using procedural fallback.`, error);
    }
  }

  const group = new THREE.Group();
  const visual = new THREE.Group();
  group.add(visual);
  const style = def.style;
  const paint = paintMat(def.color);
  const carbon = carbonMat();
  const glass = glassMat();
  const chrome = chromeMat();
  const L = style.length, W = style.width;

  const paintGeos = [], carbonGeos = [], glassGeos = [], chromeGeos = [];
  const headGeos = [], tailGeos = [], seatGeos = [];
  const add = (arr, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    if (x || y || z) geo.translate(x, y, z);
    arr.push(geo);
    return geo;
  };

  add(paintGeos, loftBody(style));

  if (!style.roadster) {
    add(glassGeos, loftCabin(style));
    add(paintGeos, new THREE.BoxGeometry(W * .64, .045, 1.35), 0, style.roof + .015, .32);
    for (const side of [-1, 1]) {
      add(carbonGeos, new THREE.BoxGeometry(.055, .045, 1.02), side * W * .31, style.roof - .16, -.22, -.7, 0, 0);
      add(carbonGeos, new THREE.BoxGeometry(.06, .4, .07), side * W * .34, style.bodyTop + .18, .68);
    }
  } else {
    add(carbonGeos, new THREE.BoxGeometry(W * .68, .18, 1.35), 0, style.bodyTop - .02, .26);
    add(glassGeos, new THREE.BoxGeometry(W * .72, .46, .035), 0, style.bodyTop + .18, style.cabinFront + .14, -.52, 0, 0);
    add(carbonGeos, new THREE.BoxGeometry(W * .74, .035, .06), 0, style.bodyTop + .41, style.cabinFront + .02);
    for (const side of [-1, 1]) {
      add(chromeGeos, new THREE.BoxGeometry(.075, .31, .075), side * .4, style.bodyTop + .15, .76);
      add(seatGeos, new THREE.BoxGeometry(.43, .35, .12), side * .38, style.bodyTop + .16, .28, -.12, 0, 0);
    }
  }

  add(carbonGeos, new THREE.BoxGeometry(W * .98, .07, .42), 0, .28, -L / 2 + .12);
  add(carbonGeos, new THREE.BoxGeometry(W * .9, .12, .34), 0, .27, L / 2 - .12);
  for (const side of [-1, 1]) {
    add(carbonGeos, new THREE.BoxGeometry(.09, .12, L * .58), side * (W / 2 - .02), .31, .08);
    add(paintGeos, new THREE.BoxGeometry(.25, .1, .16), side * (W / 2 + .1), style.bodyTop + .08, -.34);
    add(glassGeos, new THREE.BoxGeometry(.18, .06, .01), side * (W / 2 + .1), style.bodyTop + .08, -.42);
  }
  add(carbonGeos, new THREE.BoxGeometry(W * .42, .16, .05), 0, .54, -L / 2 - .015);

  if (style.headlight === 'square') {
    add(headGeos, new THREE.BoxGeometry(.46, .17, .05), -.58, .72, -L / 2 - .01);
    add(headGeos, new THREE.BoxGeometry(.46, .17, .05), .58, .72, -L / 2 - .01);
  } else if (style.headlight === 'popup') {
    add(headGeos, new THREE.BoxGeometry(.5, .055, .25), -.55, .82, -L / 2 + .22);
    add(headGeos, new THREE.BoxGeometry(.5, .055, .25), .55, .82, -L / 2 + .22);
  } else if (style.headlight === 'round') {
    for (const x of [-.6, .6]) {
      add(headGeos, new THREE.CylinderGeometry(.15, .15, .06, 10), x, .73, -L / 2 - .005, Math.PI / 2, 0, 0);
    }
  } else {
    add(headGeos, new THREE.BoxGeometry(.62, .09, .05), -.5, .74, -L / 2 - .01);
    add(headGeos, new THREE.BoxGeometry(.62, .09, .05), .5, .74, -L / 2 - .01);
  }

  if (style.taillight === 'quad') {
    for (const x of [-.68, -.43, .43, .68]) {
      add(tailGeos, new THREE.CylinderGeometry(.12, .12, .06, 8), x, .77, L / 2 + .015, Math.PI / 2, 0, 0);
    }
  } else if (style.taillight === 'bar' || style.taillight === 'slimbar') {
    add(tailGeos, new THREE.BoxGeometry(W * .74, style.taillight === 'bar' ? .13 : .08, .05), 0, .79, L / 2 + .02);
    add(tailGeos, new THREE.BoxGeometry(.22, .07, .06), -.48, .64, L / 2 + .02);
    add(tailGeos, new THREE.BoxGeometry(.22, .07, .06), .48, .64, L / 2 + .02);
  } else {
    for (const x of [-.6, .6]) {
      add(tailGeos, new THREE.CylinderGeometry(.145, .145, .06, 10), x, .78, L / 2 + .015, Math.PI / 2, 0, 0);
    }
  }

  for (const x of [-.45, .45]) {
    add(chromeGeos, new THREE.CylinderGeometry(.075, .075, .28, 8), x, .33, L / 2 + .08, Math.PI / 2, 0, 0);
  }

  if (style.spoiler === 'gt') {
    add(carbonGeos, new THREE.BoxGeometry(W * .86, .055, .36), 0, 1.15, L / 2 - .27);
    for (const x of [-.56, .56]) add(carbonGeos, new THREE.BoxGeometry(.055, .27, .16), x, 1.01, L / 2 - .27);
  } else if (style.spoiler === 'rx7') {
    add(carbonGeos, new THREE.BoxGeometry(W * .84, .05, .28), 0, 1.08, L / 2 - .24);
    for (const x of [-.6, .6]) add(carbonGeos, new THREE.BoxGeometry(.05, .18, .13), x, .98, L / 2 - .24);
  } else if (style.spoiler === 'supra') {
    add(carbonGeos, new THREE.BoxGeometry(W * .92, .06, .42), 0, 1.36, L / 2 - .31);
    for (const x of [-.62, .62]) add(carbonGeos, new THREE.BoxGeometry(.06, .42, .17), x, 1.16, L / 2 - .31);
  } else {
    add(carbonGeos, new THREE.BoxGeometry(W * .72, .04, .17), 0, .97, L / 2 - .06);
  }

  const plate = new THREE.Mesh(new THREE.BoxGeometry(.46, .16, .02), new THREE.MeshBasicMaterial({ color: 0xdce6f2 }));
  plate.position.set(0, .52, L / 2 + .04);
  visual.add(plate);

  const headMat = lightMat(0xfff2cf, 2.6);
  const tailMat = lightMat(0xe0102a, 2.2);
  const headlights = new THREE.Mesh(mergeGeoms(headGeos), headMat);
  const taillights = new THREE.Mesh(mergeGeoms(tailGeos), tailMat);
  visual.add(headlights, taillights);

  visual.add(new THREE.Mesh(mergeGeoms(paintGeos), paint));
  visual.add(new THREE.Mesh(mergeGeoms(carbonGeos), carbon));
  if (glassGeos.length) visual.add(new THREE.Mesh(mergeGeoms(glassGeos), glass));
  if (chromeGeos.length) visual.add(new THREE.Mesh(mergeGeoms(chromeGeos), chrome));
  if (seatGeos.length) {
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1b090d, roughness: .8 });
    visual.add(new THREE.Mesh(mergeGeoms(seatGeos), seatMat));
  }

  const underMat = new THREE.MeshBasicMaterial({
    map: glowTexture(), color: def.underglow, transparent: true, opacity: opts.underglow === false ? 0 : .28,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.85, L * 1.12), underMat);
  under.rotation.x = -Math.PI / 2;
  under.position.y = .045;
  visual.add(under);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeBlobShadowTexture(), transparent: true, opacity: .62, depthWrite: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.32, L * 1.08), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .012;
  visual.add(shadow);

  const wheelGeo = makeWheelGeometry(style.wheelRadius, .27);
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .55, roughness: .44 });
  const wheels = [];
  const halfBase = style.wheelBase / 2;
  for (const [x, z, front] of [
    [-(W / 2 - .035), -halfBase, true], [(W / 2 - .035), -halfBase, true],
    [-(W / 2 - .035), halfBase, false], [(W / 2 - .035), halfBase, false]
  ]) wheels.push(addWheel(group, wheelGeo, wheelMat, x, style.wheelRadius, z, front));

  const headGlowL = addGlowSprite(visual, -.62, .74, -L / 2 - .08, 0xffe3ad, 1.3, .8);
  const headGlowR = addGlowSprite(visual, .62, .74, -L / 2 - .08, 0xffe3ad, 1.3, .8);
  const tailGlow = addGlowSprite(visual, 0, .78, L / 2 + .1, 0xff1d3f, .95, .3);

  group.userData = {
    def, visual, wheels, headlights, taillights, tailMat, headMat, under, shadow,
    headGlowL, headGlowR, tailGlow, paint, brakeOn: false, length: L, width: W
  };
  group.position.set(0, 0, 0);
  return group;
}

export function createPoliceCar() {
  const def = {
    id: 'police', color: 0x0c1017, underglow: 0x2048ff,
    style: {
      length: 4.9, width: 1.95, bodyTop: 1.08, roof: 1.5, cabinFront: -.78, cabinRear: 1.6,
      wheelBase: 2.8, wheelRadius: .39, spoiler: 'none', headlight: 'square', taillight: 'bar', roadster: false
    }
  };
  const group = new THREE.Group();
  const visual = new THREE.Group();
  group.add(visual);
  const paint = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: .7, roughness: .3, envMapIntensity: 1.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xdde5ef, metalness: .5, roughness: .36 });
  const carbon = carbonMat();
  const glass = glassMat();
  const L = def.style.length, W = def.style.width;
  const body = new THREE.Mesh(loftBody(def.style), paint);
  visual.add(body);
  const cabin = new THREE.Mesh(loftCabin(def.style), glass);
  visual.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W * .62, .045, 1.4), paint);
  roof.position.set(0, def.style.roof + .015, .3);
  visual.add(roof);
  // white doors with police graphic
  const policeTex = makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e7edf5'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0a0d12'; ctx.fillRect(0, h - 14, w, 14);
    ctx.font = '800 74px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0a0d12'; ctx.fillText('LAPD', w / 2, h * .48);
    ctx.font = '700 22px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.fillText('VERDUGO CITY', w / 2, h * .82);
  });
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .52), new THREE.MeshBasicMaterial({ map: policeTex, toneMapped: false }));
    door.position.set(side * (W / 2 + .012), .7, -.05);
    door.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    visual.add(door);
  }
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(W * .98, .08, .4), carbon);
  splitter.position.set(0, .27, -L / 2 + .12); visual.add(splitter);
  const pushbar = new THREE.Mesh(new THREE.BoxGeometry(W * .8, .32, .09), new THREE.MeshStandardMaterial({ color: 0x20252d, metalness: .7, roughness: .4 }));
  pushbar.position.set(0, .53, -L / 2 - .07); visual.add(pushbar);
  // headlights
  const headParts = [boxAt(.44, .15, .05, -.6, .74, -L / 2 - .01, 0xeaf6ff), boxAt(.44, .15, .05, .6, .74, -L / 2 - .01, 0xeaf6ff)];
  visual.add(new THREE.Mesh(mergeGeoms(headParts), lightMat(0xeaf6ff, 2.8)));
  const tailParts = [boxAt(W * .74, .15, .05, 0, .79, L / 2 + .02, 0xff1838)];
  const tailMat = lightMat(0xff1838, 2.6);
  visual.add(new THREE.Mesh(mergeGeoms(tailParts), tailMat));
  // light bar
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, .08, .25), carbon);
  barBase.position.set(0, def.style.roof + .08, .3); visual.add(barBase);
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff1535, toneMapped: false });
  const blueMat = new THREE.MeshBasicMaterial({ color: 0x2f6dff, toneMapped: false });
  const redBar = new THREE.Mesh(new THREE.BoxGeometry(.55, .13, .21), redMat);
  redBar.position.set(-.38, def.style.roof + .16, .3); visual.add(redBar);
  const blueBar = new THREE.Mesh(new THREE.BoxGeometry(.55, .13, .21), blueMat);
  blueBar.position.set(.38, def.style.roof + .16, .3); visual.add(blueBar);
  const redGlow = addGlowSprite(visual, -.4, def.style.roof + .2, .3, 0xff1535, 2.6, .9);
  const blueGlow = addGlowSprite(visual, .4, def.style.roof + .2, .3, 0x2f6dff, 2.6, .9);
  const headGlowL = addGlowSprite(visual, -.62, .75, -L / 2 - .08, 0xdff2ff, 1.4, .8);
  const headGlowR = addGlowSprite(visual, .62, .75, -L / 2 - .08, 0xdff2ff, 1.4, .8);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.35, L * 1.1), new THREE.MeshBasicMaterial({ map: makeBlobShadowTexture(), transparent: true, opacity: .62, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .012; visual.add(shadow);
  const wheelGeo = makeWheelGeometry(def.style.wheelRadius, .28);
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .55, roughness: .44 });
  const wheels = [];
  for (const [x, z, front] of [
    [-(W / 2 - .035), -def.style.wheelBase / 2, true], [(W / 2 - .035), -def.style.wheelBase / 2, true],
    [-(W / 2 - .035), def.style.wheelBase / 2, false], [(W / 2 - .035), def.style.wheelBase / 2, false]
  ]) wheels.push(addWheel(group, wheelGeo, wheelMat, x, def.style.wheelRadius, z, front));
  group.userData = { wheels, visual, redMat, blueMat, redBar, blueBar, redGlow, blueGlow, tailMat, headGlowL, headGlowR, L, W, lightPhase: Math.random() * 10 };
  return group;
}

export function updateCarVisual(car, dt, state = {}) {
  const u = car.userData;
  if (!u) return;
  const speed = Math.abs(state.speed || 0);
  const wheelSpin = (state.wheelSpin || 0);
  for (const w of u.wheels) {
    if (w.wheel) {
      w.wheel.rotation.x = wheelSpin;
      if (w.front) w.pivot.rotation.y = state.steer * .34;
    } else if (w.spin) {
      w.spin.rotation.x = wheelSpin;
      if (w.front && !w.merged) w.steer.rotation.y = state.steer * .3;
    }
  }
  const v = u.visual;
  if (v) {
    v.rotation.z = (state.roll || 0);
    v.rotation.x = (state.pitch || 0);
    v.position.y = state.bob || 0;
  }
  if (u.tailMat) u.tailMat.emissiveIntensity = state.brake ? 3.4 : 1.45;
  if (u.tailGlow) u.tailGlow.material.opacity = state.brake ? .62 : .24;
  if (u.headGlowL) {
    const flicker = .8 + Math.sin(performance.now() * .006 + car.id) * .03;
    u.headGlowL.material.opacity = flicker;
    u.headGlowR.material.opacity = flicker;
  }
  if (u.under) {
    u.under.material.opacity = state.underglow ?? .34;
  }
}
