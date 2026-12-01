import * as THREE from '../assets/three.module.min.js';
import {
  makeCanvasTexture, makeAsphaltTexture, makeSidewalkTexture, makeCheckerTexture,
  makeBillboardTexture, makeSignTexture, makeRoadSignTexture, makePalmGeometry,
  makeLampGeometry, makeStars, glowTexture, softTexture, mergeGeoms, colorize,
  boxAt, mulberry32, rand, randInt, pick, clamp
} from './utils.js';

export const TRACK = {
  startZ: 0,
  finishZ: -2600,
  length: 2600,
  roadHalf: 10.5,
  lanes: [-8.25, -4.95, -1.65, 1.65, 4.95, 8.25]
};

function makeEnvTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#02040c');
    g.addColorStop(.34, '#0b1230');
    g.addColorStop(.52, '#251a44');
    g.addColorStop(.6, '#4b1f3a');
    g.addColorStop(.68, '#0d1222');
    g.addColorStop(1, '#020305');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // neon smear on the horizon
    const colors = ['#ff5a1f', '#50e4ff', '#ff2d8a', '#ffb03a', '#2f6dff'];
    for (let i = 0; i < 22; i++) {
      const x = Math.random() * w;
      const y = h * .55 + Math.random() * h * .12;
      const c = colors[Math.floor(Math.random() * colors.length)];
      ctx.fillStyle = c;
      ctx.globalAlpha = .14 + Math.random() * .24;
      ctx.fillRect(x, y, 2 + Math.random() * 18, 1 + Math.random() * 2);
      ctx.globalAlpha = .05;
      ctx.fillRect(x, y - 4, 2 + Math.random() * 10, 10);
    }
    ctx.globalAlpha = 1;
    // cool city glow
    const rg = ctx.createRadialGradient(w * .5, h * .55, 0, w * .5, h * .55, w * .6);
    rg.addColorStop(0, 'rgba(120,160,255,.2)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
  });
}

function makeSky() {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(720, 28, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x02030a) },
      midColor: { value: new THREE.Color(0x0b1025) },
      horizonColor: { value: new THREE.Color(0x25162f) },
      glowColor: { value: new THREE.Color(0x9c3a2c) }
    },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vPos;
      uniform vec3 topColor, midColor, horizonColor, glowColor;
      void main(){
        float h = normalize(vPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.34, h));
        col = mix(col, topColor, smoothstep(0.22, 0.86, h));
        float glow = exp(-max(h, 0.0) * 16.0) * smoothstep(-0.08, 0.08, h);
        col += glowColor * glow * 0.34;
        float band = exp(-abs(h - 0.015) * 55.0);
        col += vec3(0.9, 0.28, 0.1) * band * 0.13;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  group.add(new THREE.Mesh(geo, mat));
  const stars = new THREE.Points(makeStars(), new THREE.PointsMaterial({
    size: 1.25, vertexColors: true, transparent: true, opacity: .68,
    depthWrite: false, fog: false, map: glowTexture(), blending: THREE.AdditiveBlending
  }));
  group.add(stars);
  const moonMat = new THREE.SpriteMaterial({
    map: softTexture(), color: 0xb9d5ff, transparent: true, opacity: .8,
    depthWrite: false, fog: false, blending: THREE.AdditiveBlending
  });
  const moon = new THREE.Sprite(moonMat);
  moon.position.set(175, 155, -560);
  moon.scale.set(36, 36, 1);
  group.add(moon);
  const moonCore = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xf4f8ff, transparent: true, opacity: .8,
    depthWrite: false, fog: false, blending: THREE.AdditiveBlending
  }));
  moonCore.position.copy(moon.position);
  moonCore.scale.set(15, 15, 1);
  group.add(moonCore);
  return group;
}

function makeGantry(z, main, sub, color, finish = false) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1c222b, metalness: .7, roughness: .42 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c1017, metalness: .5, roughness: .7 });
  for (const x of [-11.6, 11.6]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(.65, 7.3, .65), metal);
    pillar.position.set(x, 3.65, z);
    group.add(pillar);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, .4, 1.1), dark);
    foot.position.set(x, .2, z);
    group.add(foot);
  }
  const truss = new THREE.Mesh(new THREE.BoxGeometry(24.2, .75, .55), metal);
  truss.position.set(0, 7.25, z);
  group.add(truss);
  const truss2 = new THREE.Mesh(new THREE.BoxGeometry(24.2, .2, .2), metal);
  truss2.position.set(0, 6.82, z);
  group.add(truss2);
  const tex = makeBillboardTexture([main, sub, finish ? 'VERDUGO CITY // 2.6 KM' : 'STREET DIVISION // 02:47 AM'], {
    w: 768, h: 224, accent: color, hot: finish ? '#ffb03a' : '#ff5a1f', bars: true
  });
  const bannerMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 4.4), bannerMat);
  banner.position.set(0, 6.25, z + .4);
  group.add(banner);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity: .18, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  }));
  glow.position.set(0, 6.2, z + .1);
  glow.scale.set(17, 7, 1);
  group.add(glow);
  return group;
}

function makeStartLights(z) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x171b22, metalness: .7, roughness: .4 });
  const backing = new THREE.Mesh(new THREE.BoxGeometry(5.3, 1.15, .3), metal);
  backing.position.set(0, 4.4, z - .2);
  group.add(backing);
  const lights = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x28070c, toneMapped: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.38, 12, 8), mat);
    bulb.position.set(-1.55 + i * 1.55, 4.4, z + .02);
    group.add(bulb);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xff1838, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    }));
    glow.position.copy(bulb.position);
    glow.scale.set(2.4, 2.4, 1);
    group.add(glow);
    lights.push({ bulb, mat, glow, glowMat: glow.material });
  }
  return { group, lights };
}

function makeBillboardPlane(texture, w, h, x, y, z, side) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  plane.position.set(x, y, z);
  group.add(plane);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0x7bcaff, transparent: true, opacity: .12,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  }));
  glow.position.set(x - side * .2, y, z);
  glow.scale.set(w * 1.3, h * 1.5, 1);
  group.add(glow);
  return group;
}

function makeLandmarks(scene, rng) {
  const group = new THREE.Group();
  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: 0x2a2024, roughness: .85 }),
    wall2: new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: .85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0c1016, roughness: .8 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: .6, roughness: .45 }),
    white: new THREE.MeshStandardMaterial({ color: 0xcbd5df, roughness: .6 }),
    red: new THREE.MeshStandardMaterial({ color: 0x6e1a1a, roughness: .8 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x123f42, roughness: .65 }),
    glowPink: new THREE.MeshBasicMaterial({ color: 0xff2d8a, toneMapped: false }),
    glowAmber: new THREE.MeshBasicMaterial({ color: 0xffb03a, toneMapped: false }),
    glowCyan: new THREE.MeshBasicMaterial({ color: 0x50e4ff, toneMapped: false })
  };
  const addBox = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); group.add(m); return m;
  };
  const addSign = (text, x, y, z, side, color, w = 3.2, h = 6.5) => {
    const tex = makeSignTexture(text, color);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    p.position.set(x, y, z); p.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; group.add(p);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color), transparent: true, opacity: .18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.position.set(x - side * .3, y, z); glow.scale.set(w * 2.2, h * 1.7, 1); group.add(glow);
    return p;
  };
  const addBillboard = (lines, x, y, z, side, color, w = 7.2, h = 3.4) => {
    const tex = makeBillboardTexture(lines, { w: 640, h: 300, accent: color, hot: '#ff5a1f', bars: true });
    group.add(makeBillboardPlane(tex, w, h, x, y, z, side));
  };

  // Sunset Diner
  addBox(13, 6.5, 24, -25, 3.25, -235, mats.wall);
  addBox(14, .5, 26, -24.5, 6.4, -235, mats.dark);
  addBox(11, 2.2, .3, -18.2, 3.4, -235, mats.dark);
  addSign('DINER', -18.1, 5.3, -235, -1, '#ff2d8a', 2.6, 4.6);
  addBillboard(['SUNSET', 'DINER', 'OPEN 24H'], -17.9, 4.0, -243, -1, '#ff2d8a', 7.2, 3.2);
  for (let i = 0; i < 4; i++) addBox(2.1, .1, 1.4, -18.7, 3.0, -245 + i * 6, mats.glowPink);
  // SOL gas station
  addBox(17, 5.7, 17, 28, 2.85, -720, mats.wall2);
  addBox(18, .55, 18, 24, 6.0, -720, mats.metal);
  for (const [x, z] of [[16, -713], [16, -727], [32, -713], [32, -727]]) addBox(.55, 5.8, .55, x, 2.9, z, mats.metal);
  for (const z of [-714, -721, -728]) addBox(1.1, 1.7, .7, 24, .85, z, mats.dark);
  addSign('SOL', 16.2, 7.8, -720, 1, '#50e4ff', 3.2, 5.2);
  addBillboard(['SOL 24', 'FUEL // ICE', '$4.99'], 15.8, 4.8, -730, 1, '#50e4ff', 7.5, 3.4);
  // Neon Motel
  addBox(14, 9.5, 30, -26, 4.75, -1270, mats.red);
  for (let f = 0; f < 2; f++) addBox(14.4, .18, 30, -25.8, 3.2 + f * 3.1, -1270, mats.dark);
  for (let i = 0; i < 7; i++) addBox(.08, 1.1, 1.5, -18.8, 2.7 + (i % 2) * 3.1, -1284 + i * 4.2, i % 2 ? mats.glowAmber : mats.glowCyan);
  addSign('MOTEL', -18.4, 11.5, -1256, -1, '#ff2d8a', 2.4, 8.8);
  addBillboard(['MOTEL', 'VACANCY', 'HBO // COLOR TV'], -18.2, 5.8, -1290, -1, '#ff2d8a', 7.0, 3.2);
  // Taco stand
  addBox(9, 3.8, 11, 24, 1.9, -1810, mats.teal);
  addBox(11, .4, 13, 23.8, 3.9, -1810, mats.dark);
  addBox(8, .8, .2, 18.5, 3.1, -1810, mats.glowAmber);
  addSign('TACOS', 18.2, 5.8, -1810, 1, '#ffb03a', 3.4, 5.2);
  addBillboard(['TACOS', '24 HOURS', 'AL PASTOR // BIRRIA'], 17.9, 4.8, -1822, 1, '#ffb03a', 7.2, 3.2);
  // Car wash
  addBox(15, 5.2, 20, -26, 2.6, -2260, mats.wall2);
  addBox(16, .4, 22, -25.7, 5.25, -2260, mats.metal);
  addSign('WASH', -18.3, 7.8, -2260, -1, '#50e4ff', 3.4, 5.0);
  for (let i = 0; i < 4; i++) addBox(1.8, 2.4, .16, -19.2, 1.2, -2268 + i * 5, mats.glowCyan);
  // Overpass signs / distant skyline points
  return group;
}

function makeConstructionZone(z, centerX, width) {
  const group = new THREE.Group();
  const parts = [];
  const barrierGeo = new THREE.BoxGeometry(1.75, .68, .34);
  for (let i = 0; i < 4; i++) {
    const g = barrierGeo.clone();
    g.translate(centerX - width / 2 + .8 + i * (width / 4.1), .36, z);
    colorize(g, i % 2 ? 0xc9ced6 : 0xe35b1c, .06);
    parts.push(g);
    const stripe = new THREE.BoxGeometry(1.5, .13, .36);
    stripe.translate(centerX - width / 2 + .8 + i * (width / 4.1), .52, z - .01);
    colorize(stripe, 0xf0f3f6);
    parts.push(stripe);
  }
  const coneGeo = new THREE.ConeGeometry(.2, .55, 6);
  for (let i = 0; i < 7; i++) {
    const g = coneGeo.clone();
    g.translate(centerX - width / 2 - .7 + i * (width / 6), .28, z - 1.2 + (i % 2) * 2.4);
    colorize(g, 0xff5a1f);
    parts.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: .1 }));
  group.add(mesh);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffa31a, transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  sprite.position.set(centerX, 1.0, z);
  sprite.scale.set(2.2, 2.2, 1);
  group.add(sprite);
  return { group, sprite };
}

function makePickup(x, z) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x50e4ff, toneMapped: false });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(.42, .09, 8, 18), mat);
  torus.rotation.x = Math.PI / 2;
  group.add(torus);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .9, 8), new THREE.MeshBasicMaterial({ color: 0xd5fbff, toneMapped: false }));
  group.add(core);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x50e4ff, transparent: true, opacity: .65, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.set(2.2, 2.2, 1);
  group.add(glow);
  group.position.set(x, 1.05, z);
  return group;
}

export function createWorld(scene, quality = 'high') {
  const rng = mulberry32(0x5eed1337);
  const world = {
    startLights: null, pickups: [], flickers: [], obstacles: [],
    lampGlow: null, sky: null, finishZ: TRACK.finishZ, track: TRACK
  };

  // Environment reflections for the car paint.
  const env = makeEnvTexture();
  env.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = env;
  scene.environmentIntensity = .72;

  scene.fog = new THREE.FogExp2(0x080c17, 0.00215);
  scene.background = new THREE.Color(0x02040a);

  const hemi = new THREE.HemisphereLight(0x8ea8ff, 0x170b13, .78);
  scene.add(hemi);
  const moonLight = new THREE.DirectionalLight(0xa9c7ff, 1.05);
  moonLight.position.set(-55, 85, 30);
  scene.add(moonLight);
  const ambient = new THREE.AmbientLight(0x2a2347, .42);
  scene.add(ambient);
  const warm = new THREE.DirectionalLight(0xff7b3d, .26);
  warm.position.set(40, 20, -80);
  scene.add(warm);

  const sky = makeSky();
  world.sky = sky;
  scene.add(sky);

  // Road
  const asphalt = makeAsphaltTexture();
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphalt, color: 0x9aa0ad, roughness: .34, metalness: .38, envMapIntensity: .78
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(21, 3700), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -1800);
  scene.add(road);

  const sidewalkTex = makeSidewalkTexture();
  const walkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, color: 0x9da3ad, roughness: .92 });
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 3700), walkMat);
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(side * 14.2, .055, -1800);
    scene.add(walk);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(.35, .24, 3700), new THREE.MeshStandardMaterial({ color: 0x353b44, roughness: .82 }));
    curb.position.set(side * 10.7, .12, -1800);
    scene.add(curb);
  }

  // Lane markings
  const dashGeo = new THREE.BoxGeometry(.13, .012, 3.4);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xbacbdd, transparent: true, opacity: .68, toneMapped: false, depthWrite: false });
  // Three southbound lanes, four northbound lanes (the player's side).
  const dashLines = [-6.6, -3.3, 2.5, 5.0, 7.5];
  const dashCount = dashLines.length * 310;
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const m4 = new THREE.Matrix4();
  let di = 0;
  for (const x of dashLines) {
    for (let z = 25; z > -3650; z -= 12) {
      m4.makeTranslation(x, .032, z);
      dashes.setMatrixAt(di++, m4);
    }
  }
  dashes.count = di;
  dashes.frustumCulled = false;
  scene.add(dashes);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xc7d7e8, transparent: true, opacity: .58, toneMapped: false, depthWrite: false });
  for (const side of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(.13, .012, 3680), lineMat);
    line.position.set(side * 9.94, .031, -1800);
    scene.add(line);
  }
  const yellowMat = new THREE.MeshBasicMaterial({ color: 0xffa21d, transparent: true, opacity: .7, toneMapped: false, depthWrite: false });
  for (const x of [-.17, .17]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(.11, .012, 3680), yellowMat);
    line.position.set(x, .032, -1800);
    scene.add(line);
  }

  const checker = makeCheckerTexture();
  for (const [z, finish] of [[-3, false], [TRACK.finishZ, true]]) {
    const mat = new THREE.MeshBasicMaterial({ map: checker, toneMapped: false });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(21, 1.8), mat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, .04, z);
    scene.add(line);
  }

  // Gantries and start lights
  scene.add(makeGantry(-5.8, 'VERDUGO', 'BOULEVARD // MIDNIGHT RUN', '#50e4ff', false));
  scene.add(makeGantry(TRACK.finishZ - 2.2, 'FINISH', 'VERDUGO CITY // 2.6 KM', '#ffb03a', true));
  const startLights = makeStartLights(-4.9);
  world.startLights = startLights.lights;
  scene.add(startLights.group);

  // Light the launch grid so the cars read clearly during the countdown.
  const gridLight = new THREE.SpotLight(0xcfe4ff, 240, 30, .95, .78, 1.15);
  gridLight.position.set(0, 7.6, 0.5);
  gridLight.target.position.set(0, 0, -1.5);
  scene.add(gridLight, gridLight.target);

  // Barriers along the boulevard
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3d424b, roughness: .82 });
  for (const side of [-1, 1]) {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(.55, .82, 3680), concreteMat);
    barrier.position.set(side * 10.95, .41, -1800);
    scene.add(barrier);
  }
  const markerGeo = new THREE.BoxGeometry(.16, .12, .5);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f, toneMapped: false });
  const markerCount = 2 * 320;
  const markers = new THREE.InstancedMesh(markerGeo, markerMat, markerCount);
  let mi = 0;
  for (const side of [-1, 1]) {
    for (let z = 15; z > -3620; z -= 12) {
      m4.makeTranslation(side * 10.66, .67, z);
      markers.setMatrixAt(mi++, m4);
    }
  }
  markers.count = mi;
  markers.frustumCulled = false;
  scene.add(markers);

  // Buildings
  const buildingData = [];
  const skipZones = [[-235, 28], [-720, 28], [-1270, 32], [-1810, 25], [-2260, 25]];
  const palette = [0x11151d, 0x151923, 0x1b1a22, 0x181d25, 0x231d23, 0x101820, 0x242129, 0x16141a];
  for (const side of [-1, 1]) {
    let z = 42;
    while (z > -3620) {
      const frontage = rand(9, 22);
      const gap = rand(1.5, 5);
      const cz = z - frontage / 2;
      const skipped = skipZones.some(([sz, sw]) => Math.abs(cz - sz) < sw);
      if (!skipped) {
        const depth = rand(10, 24);
        const far = clamp((-cz - 1500) / 2100, 0, 1);
        const height = rand(8, 34) + far * rand(10, 60) + (rng() > .9 ? rand(12, 40) : 0);
        const front = 17.2 + rand(0, 3.5);
        const x = side * (front + depth / 2);
        buildingData.push({ x, z: cz, depth, frontage, height, side, front, color: pick(palette) });
      }
      z = cz - frontage / 2 - gap;
    }
  }

  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const bMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, metalness: .08, vertexColors: false });
  const buildings = new THREE.InstancedMesh(bGeo, bMat, buildingData.length);
  buildings.frustumCulled = false;
  const color = new THREE.Color();
  buildingData.forEach((b, i) => {
    m4.compose(new THREE.Vector3(b.x, b.height / 2, b.z), new THREE.Quaternion(), new THREE.Vector3(b.depth, b.height, b.frontage));
    buildings.setMatrixAt(i, m4);
    color.setHex(b.color);
    buildings.setColorAt(i, color);
  });
  scene.add(buildings);

  // Lit windows
  const winGeo = new THREE.PlaneGeometry(.9, 1.18);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: .9 });
  const windows = [];
  const winColors = [0xffd58a, 0xffb257, 0x9edcff, 0xffefc2, 0x6ab8ff, 0xff8b6b];
  for (const b of buildingData) {
    const cols = Math.max(2, Math.floor(b.frontage / 3.2));
    const rows = Math.min(9, Math.max(1, Math.floor(b.height / 4)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rng() < .48) continue;
        const wz = b.z - b.frontage / 2 + (c + .5) * (b.frontage / cols);
        const wy = 3 + r * (b.height - 3.5) / rows;
        windows.push({ x: b.side * (b.front - .03), y: wy, z: wz, side: b.side, color: pick(winColors), sx: .7 + rng() * .55, sy: .72 + rng() * .5 });
      }
    }
  }
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, windows.length);
  winMesh.frustumCulled = false;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  windows.forEach((w, i) => {
    e.set(0, w.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(w.x, w.y, w.z), q, new THREE.Vector3(w.sx, w.sy, 1));
    winMesh.setMatrixAt(i, m4);
    color.setHex(w.color);
    winMesh.setColorAt(i, color);
  });
  scene.add(winMesh);

  // Ground-floor neon strips
  const stripGeo = new THREE.BoxGeometry(.12, .13, 1);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const strips = [];
  for (const b of buildingData) {
    if (rng() < .4) continue;
    const n = rng() > .6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      strips.push({ x: b.side * (b.front - .02), y: 2.65 + i * .55, z: b.z + (rng() - .5) * b.frontage * .3, side: b.side, len: b.frontage * (.25 + rng() * .35), color: pick([0x50e4ff, 0xff2d8a, 0xffb03a, 0xff5a1f, 0x8b8bff]) });
    }
  }
  const stripMesh = new THREE.InstancedMesh(stripGeo, stripMat, strips.length);
  stripMesh.frustumCulled = false;
  strips.forEach((s, i) => {
    m4.compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, s.len));
    stripMesh.setMatrixAt(i, m4);
    color.setHex(s.color);
    stripMesh.setColorAt(i, color);
  });
  scene.add(stripMesh);

  // Rooftop edge lights
  const roofLights = [];
  for (const b of buildingData) {
    if (rng() < .7 || b.height < 20) continue;
    roofLights.push({ x: b.side * (b.front + .2), y: b.height - .5, z: b.z, side: b.side, len: b.frontage * .7, color: pick([0x50e4ff, 0xff2d8a, 0xffb03a]) });
  }
  const roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.12, .1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), roofLights.length);
  roofMesh.frustumCulled = false;
  roofLights.forEach((s, i) => {
    m4.compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, s.len));
    roofMesh.setMatrixAt(i, m4);
    color.setHex(s.color);
    roofMesh.setColorAt(i, color);
  });
  scene.add(roofMesh);

  // Billboards
  const billboardTexts = [
    [['NIGHTRUN'], -380, -1, '#50e4ff'],
    [['TURBO', 'PARTS'], -580, 1, '#ff5a1f'],
    [['VERDUGO', 'CITY'], -860, -1, '#ff2d8a'],
    [['SUSHI', '24H'], -1130, 1, '#ffb03a'],
    [['VOLT', 'ENERGY'], -1520, -1, '#50e4ff'],
    [['NO SLEEP', 'TILL DAWN'], -2030, 1, '#ff2d8a']
  ];
  for (const [lines, z, side, c] of billboardTexts) {
    const tex = makeBillboardTexture(lines, { w: 640, h: 280, accent: c, hot: '#ff5a1f', bars: true });
    const x = side * (18.2 + rng() * 2);
    scene.add(makeBillboardPlane(tex, 7.4, 3.3, x, 9 + rng() * 7, z, side));
  }

  // Palms
  const palmGeo = makePalmGeometry();
  const palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: .02 });
  const palmCount = quality === 'low' ? 74 : 112;
  const palms = new THREE.InstancedMesh(palmGeo, palmMat, palmCount);
  palms.frustumCulled = false;
  for (let i = 0; i < palmCount; i++) {
    const side = i % 2 ? 1 : -1;
    const z = rand(-30, -3600);
    const x = side * rand(14.2, 19.2);
    const s = rand(.75, 1.3);
    m4.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand(0, Math.PI * 2), 0)), new THREE.Vector3(s, s * rand(.85, 1.15), s));
    palms.setMatrixAt(i, m4);
  }
  scene.add(palms);

  // Street lamps and light pools
  const lampGeo = makeLampGeometry();
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .6, roughness: .46 });
  const lampStep = quality === 'low' ? 72 : 54;
  const lampList = [];
  for (let z = 15; z > -3600; z -= lampStep) {
    for (const side of [-1, 1]) lampList.push({ side, z });
  }
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampList.length);
  lamps.frustumCulled = false;
  const headGeo = new THREE.BoxGeometry(.55, .13, .3);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffd6a0, toneMapped: false });
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampList.length);
  heads.frustumCulled = false;
  const poolGeo = new THREE.PlaneGeometry(9.5, 9.5);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffb45f, transparent: true, opacity: .19, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampList.length);
  pools.frustumCulled = false;
  const glowPositions = new Float32Array(lampList.length * 3);
  lampList.forEach((l, i) => {
    const x = l.side * 12.1;
    const yaw = l.side > 0 ? Math.PI : 0;
    m4.compose(new THREE.Vector3(x, 0, l.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    lamps.setMatrixAt(i, m4);
    const hx = l.side * 10.0;
    m4.compose(new THREE.Vector3(hx, 8.36, l.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    heads.setMatrixAt(i, m4);
    e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(hx, .042, l.z), q, new THREE.Vector3(1, 1, 1));
    pools.setMatrixAt(i, m4);
    glowPositions[i * 3] = hx; glowPositions[i * 3 + 1] = 8.38; glowPositions[i * 3 + 2] = l.z;
  });
  scene.add(lamps, heads, pools);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPositions, 3));
  const lampGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({
    size: 2.7, map: glowTexture(), color: 0xffc879, transparent: true, opacity: .62,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
  }));
  lampGlow.frustumCulled = false;
  scene.add(lampGlow);
  world.lampGlow = lampGlow;

  // Distant skyline
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0x111725, roughness: .9, metalness: .12 });
  const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), skylineMat, 34);
  skyline.frustumCulled = false;
  for (let i = 0; i < 34; i++) {
    const x = rand(-260, 260);
    const z = -3350 - rand(0, 620);
    const h = rand(50, 220);
    const w = rand(16, 42);
    m4.compose(new THREE.Vector3(x, h / 2, z), new THREE.Quaternion(), new THREE.Vector3(w, h, rand(16, 44)));
    skyline.setMatrixAt(i, m4);
  }
  scene.add(skyline);
  const skylinePts = new Float32Array(34 * 3);
  for (let i = 0; i < 34; i++) {
    skylinePts[i * 3] = rand(-250, 250);
    skylinePts[i * 3 + 1] = rand(25, 200);
    skylinePts[i * 3 + 2] = -3400 - rand(0, 500);
  }
  const skyPoints = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(skylinePts, 3)), new THREE.PointsMaterial({
    size: 1.5, color: 0xffbd7a, transparent: true, opacity: .6, map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  }));
  scene.add(skyPoints);

  // Landmarks and signs
  scene.add(makeLandmarks(scene, rng));

  // Overpasses
  for (const [z, label] of [[-960, 'I-110 SOUTH'], [-2160, 'DOWNTOWN / 4TH ST']]) {
    const overpass = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 1.4, 9), new THREE.MeshStandardMaterial({ color: 0x2b3039, roughness: .86 }));
    deck.position.set(0, 9.1, z); overpass.add(deck);
    for (const x of [-14.5, 14.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, 9.1, 2.2), new THREE.MeshStandardMaterial({ color: 0x343942, roughness: .9 }));
      col.position.set(x, 4.55, z); overpass.add(col);
    }
    const signTex = makeRoadSignTexture([label, 'KEEP RIGHT', 'VERDUGO BLVD 1/2 MILE']);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.1), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.DoubleSide }));
    sign.position.set(5, 11.0, z + 4.55); overpass.add(sign);
    scene.add(overpass);
  }

  // Construction zones / collision areas
  for (const [z, cx, w] of [[-800, -7.4, 5.4], [-1460, 3.0, 5.8], [-1980, -3.5, 5.2]]) {
    const zone = makeConstructionZone(z, cx, w);
    world.flickers.push(zone.sprite);
    world.obstacles.push({ x: cx, z, w, l: 1.15 });
    scene.add(zone.group);
  }

  // Nitro pickups
  for (const [x, z] of [[1.25, -470], [-4.95, -1080], [6.25, -1640], [-8.25, -2340]]) {
    const p = makePickup(x, z);
    p.userData.baseY = 1.05;
    p.userData.phase = Math.random() * Math.PI * 2;
    p.userData.active = true;
    p.userData.x = x; p.userData.z = z;
    world.pickups.push(p);
    scene.add(p);
  }

  // Extra city glow sprites at the horizon
  for (const [x, z, c, s] of [[-180, -3000, 0xff5a1f, 160], [220, -2800, 0x2f6dff, 200], [0, -3500, 0xff2d8a, 240]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, opacity: .09, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    sp.position.set(x, 55, z); sp.scale.set(s, s * .42, 1); scene.add(sp);
  }

  world.update = (dt, time, camera) => {
    if (camera) sky.position.set(camera.position.x, 0, camera.position.z);
    for (const p of world.pickups) {
      if (!p.userData.active) continue;
      p.rotation.y += dt * 2.3;
      p.position.y = p.userData.baseY + Math.sin(time * 2.4 + p.userData.phase) * .16;
      const glow = p.children[2];
      if (glow) glow.material.opacity = .55 + Math.sin(time * 4 + p.userData.phase) * .15;
    }
    for (const f of world.flickers) {
      f.material.opacity = .42 + (Math.sin(time * 7.3) > 0 ? .38 : .05);
    }
  };

  world.setStartLights = (stage) => {
    // stage 0..3 = red count, 4 = green, -1 = off
    world.startLights.forEach((l, i) => {
      const on = stage === 4 ? true : (stage > 0 && i < stage);
      if (stage === 4) {
        l.mat.color.setHex(0x20ff6a);
        l.glowMat.color.setHex(0x20ff6a);
        l.glowMat.opacity = .85;
      } else if (on) {
        l.mat.color.setHex(0xff1838);
        l.glowMat.color.setHex(0xff1838);
        l.glowMat.opacity = .8;
      } else {
        l.mat.color.setHex(0x28070c);
        l.glowMat.opacity = 0;
      }
    });
  };

  world.resetPickups = () => {
    for (const p of world.pickups) {
      p.userData.active = true;
      p.visible = true;
      p.position.y = p.userData.baseY;
    }
  };

  world.setStartLights(-1);
  return world;
}
