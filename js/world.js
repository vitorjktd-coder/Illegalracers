import * as THREE from '../assets/three.module.min.js';
import {
  makeCanvasTexture, makeAsphaltTexture, makeSidewalkTexture, makeCheckerTexture,
  makeBillboardTexture, makeSignTexture, makeRoadSignTexture, makePalmGeometry,
  makeLampGeometry, makeStars, glowTexture, softTexture, mergeGeoms, colorize,
  boxAt, mulberry32, rand, randInt, pick, clamp, damp
} from './utils.js';

export const TRACK = {
  startZ: 0,
  finishZ: -2600,
  length: 2600,
  roadHalf: 10.5,
  lanes: [-8.25, -4.95, -1.65, 1.65, 4.95, 8.25]
};

// Five neighbourhoods along the boulevard. Each one changes the skyline, the
// street furniture, the light colour and the atmosphere so the run keeps
// unfolding instead of repeating the same block for 2.6 km.
export const DISTRICTS = [
  {
    id: 'downtown', name: 'DOWNTOWN', sub: 'NEON CORE', color: '#50e4ff',
    from: 90, to: -640,
    palette: [0x11151d, 0x151923, 0x1b1a22, 0x181d25, 0x231d23, 0x101820, 0x242129, 0x16141a],
    height: [22, 58], frontage: [10, 21], gap: [1.2, 4], depth: [12, 26],
    setback: [16.8, 19.4], density: 1, windowLit: .56, neon: .82, roof: .4,
    neonColors: [0x50e4ff, 0xff2d8a, 0x8b8bff, 0xffb03a],
    lamp: 0xffd6a0, fog: 0x0a0c18, fogDensity: .00225
  },
  {
    id: 'autorow', name: 'AUTO ROW', sub: 'GARAGES // SPEED SHOPS', color: '#ff5a1f',
    from: -640, to: -1120,
    palette: [0x171b20, 0x1d2329, 0x222019, 0x141c22, 0x2a2620, 0x10161b],
    height: [6, 17], frontage: [14, 29], gap: [3, 9], depth: [12, 22],
    setback: [17.5, 21.5], density: .96, windowLit: .26, neon: .5, roof: .08,
    neonColors: [0xff5a1f, 0xffb03a, 0x50e4ff],
    lamp: 0xd8e8ff, fog: 0x0a0e16, fogDensity: .002
  },
  {
    id: 'motel', name: 'MOTEL STRIP', sub: 'VACANCY // NO TELL', color: '#ff2d8a',
    from: -1120, to: -1640,
    palette: [0x21161c, 0x241a22, 0x1a161f, 0x2a1a1d, 0x17141c],
    height: [8, 20], frontage: [11, 24], gap: [2, 6], depth: [11, 20],
    setback: [16.4, 19.2], density: 1, windowLit: .44, neon: .74, roof: .22,
    neonColors: [0xff2d8a, 0x50e4ff, 0xffb03a],
    lamp: 0xff9ec4, fog: 0x140b16, fogDensity: .0022
  },
  {
    id: 'mercado', name: 'MERCADO', sub: 'OPEN LATE // CASH ONLY', color: '#ffb03a',
    from: -1640, to: -2140,
    palette: [0x231d16, 0x2a2117, 0x1e1a15, 0x2b2420, 0x181a18],
    height: [5, 13], frontage: [8, 18], gap: [1.5, 4.5], depth: [10, 18],
    setback: [15.8, 17.6], density: 1, windowLit: .52, neon: .9, roof: .06,
    neonColors: [0xffb03a, 0xff5a1f, 0xffd58a, 0xff2d8a],
    lamp: 0xffb45f, fog: 0x17100a, fogDensity: .00215
  },
  {
    id: 'canyon', name: 'CANYON EDGE', sub: 'CITY LIMITS', color: '#8fb6ff',
    from: -2140, to: -2950,
    palette: [0x1a1c18, 0x20211b, 0x171914, 0x24231d],
    height: [4, 10], frontage: [12, 26], gap: [12, 30], depth: [10, 18],
    setback: [19, 25], density: .55, windowLit: .2, neon: .3, roof: .04,
    neonColors: [0x8fb6ff, 0xffb03a],
    lamp: 0xbfd4ff, fog: 0x08111c, fogDensity: .00172
  }
];

export function districtAt(z) {
  for (const d of DISTRICTS) if (z <= d.from && z > d.to) return d;
  return z > DISTRICTS[0].from ? DISTRICTS[0] : DISTRICTS[DISTRICTS.length - 1];
}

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

function makePineGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(.12, .2, 2.6, 5);
  trunk.translate(0, 1.3, 0);
  colorize(trunk, 0x241d16, .1);
  parts.push(trunk);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.ConeGeometry(1.55 - i * .34, 2.7, 6);
    cone.translate(0, 2.3 + i * 1.25, 0);
    colorize(cone, i % 2 ? 0x15251c : 0x1b2d21, .12);
    parts.push(cone);
  }
  return mergeGeoms(parts);
}

function makePowerPoleGeometry() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(.14, .2, 8.2, 5);
  pole.translate(0, 4.1, 0);
  colorize(pole, 0x2a2620, .05);
  parts.push(pole);
  const arm = new THREE.BoxGeometry(2.8, .16, .16);
  arm.translate(0, 7.7, 0);
  colorize(arm, 0x2a2620, .05);
  parts.push(arm);
  for (const x of [-1.05, 0, 1.05]) {
    const post = new THREE.BoxGeometry(.1, .28, .1);
    post.translate(x, 7.9, 0);
    colorize(post, 0x4b5560, .05);
    parts.push(post);
  }
  return mergeGeoms(parts);
}

function makeWires(sections) {
  const points = [];
  for (const { z0, z1, x, y, sag } of sections) {
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const p0 = y - Math.sin(t0 * Math.PI) * sag;
      const p1 = y - Math.sin(t1 * Math.PI) * sag;
      points.push(x, p0, z0 + (z1 - z0) * t0, x, p1, z0 + (z1 - z0) * t1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x11141a, transparent: true, opacity: .85, depthWrite: false });
  return new THREE.LineSegments(geo, mat);
}

function makeDistrictProps(rng, quality) {
  const group = new THREE.Group();
  const solid = [];
  const glow = [];
  const addBox = (arr, w, h, d, x, y, z, color, variance = .05) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    arr.push(colorize(g, color, variance));
  };
  const addTorus = (arr, radius, tube, x, y, z, color) => {
    const g = new THREE.TorusGeometry(radius, tube, 6, 14);
    g.rotateX(Math.PI / 2);
    g.translate(x, y, z);
    arr.push(colorize(g, color, .05));
  };
  const addSign = (text, x, y, z, side, color, w = 3.2, h = 5.4) => {
    const tex = makeSignTexture(text, color);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }));
    p.position.set(x, y, z);
    p.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(p);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: new THREE.Color(color), transparent: true, opacity: .2,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    }));
    halo.position.set(x - side * .35, y, z);
    halo.scale.set(w * 2.1, h * 1.5, 1);
    group.add(halo);
  };
  const addBillboard = (lines, x, y, z, side, color, w = 7.6, h = 3.4) => {
    const tex = makeBillboardTexture(lines, { w: 640, h: 300, accent: color, hot: '#ff5a1f', bars: true });
    group.add(makeBillboardPlane(tex, w, h, x, y, z, side));
  };

  // --- Downtown: two signature towers crowned with neon -------------------
  const tower = (x, z, w, h, d, body, trim) => {
    addBox(solid, w, h, d, x, h / 2, z, body);
    addBox(solid, w * .72, h * .13, d * .72, x, h + h * .06, z, body, .03);
    addBox(solid, .2, h * .58, .35, x - Math.sign(x) * (w / 2 + .06), h * .52, z, trim, 0);
    addBox(solid, .2, h * .58, .35, x - Math.sign(x) * (w / 2 + .06), h * .52, z + d * .28, trim, 0);
    addBox(glow, .14, h * .42, .16, x - Math.sign(x) * (w / 2 + .18), h * .55, z - d * .24, trim, 0);
    addBox(glow, .16, .16, d * .52, x - Math.sign(x) * (w / 2 + .18), h * .78, z, trim, 0);
    addBox(solid, .22, .22, 4.2, x, h + h * .14, z, 0x222a33);
  };
  tower(-44, -540, 19, 86, 19, 0x121925, 0x50e4ff);
  tower(40, -470, 16, 68, 16, 0x171a23, 0xff2d8a);
  addBillboard(['VERDUGO', 'NEON CORE', 'EXIT 2A // 24H'], -17.6, 12.5, -350, -1, '#50e4ff', 8.2, 3.7);

  // --- Auto Row: garage bays, tyre stacks, drums --------------------------
  addBox(solid, 21, 6.4, 19, -27, 3.2, -866, 0x1b2026);
  addBox(solid, 22, .45, 20, -26.8, 6.62, -866, 0x0d1116);
  for (const [dz, trim] of [[-9.4, 0x50e4ff], [0, 0xff5a1f], [9.4, 0xffb03a]]) {
    addBox(solid, .14, 4.4, 5.6, -16.4, 2.55, -866 + dz, 0x2d3742, .03);
    addBox(glow, .14, .5, 5.4, -16.26, 5.08, -866 + dz, trim, 0);
    for (let i = 0; i < 4; i++) addBox(glow, .08, .07, 5.4, -16.24, .7 + i * .85, -866 + dz, 0x38434f, .03);
  }
  addBox(glow, .16, .18, 18.4, -16.2, 6.05, -866, 0xffb03a, 0);
  addBox(glow, .12, .4, 1.0, -16.15, 4.7, -857, 0x50e4ff, 0);
  addBox(glow, .12, .4, 1.0, -16.15, 4.7, -875, 0x50e4ff, 0);
  addSign('GARAGE', -16.1, 8.2, -866, -1, '#ff5a1f', 3.0, 5.0);
  addBillboard(['AUTO ROW', 'TURBO // TYRES', 'NO CREDIT // CASH'], -17.5, 5.2, -900, -1, '#ff5a1f', 7.4, 3.3);
  for (const [sx, sz] of [[-13.6, -836], [-13.6, -847], [-13.6, -884], [-13.6, -895], [14.2, -930]]) {
    for (let i = 0; i < 3; i++) addTorus(solid, .52, .2, sx, .22 + i * .34, sz, 0x15171c);
  }
  for (const [x, z, c] of [[13.4, -948, 0x8a3a1c], [13.4, -953, 0x1c4d63], [13.4, -958, 0x7c6a22], [-13.8, -974, 0x2c4a2c]]) {
    const g = new THREE.CylinderGeometry(.34, .34, 1.1, 8);
    g.translate(x, .55, z);
    solid.push(colorize(g, c, .08));
  }
  addBox(solid, 1.6, 1.1, 1.1, 14.1, .55, -1010, 0x2a3138);
  addBox(solid, 1.4, .18, .9, 14.0, 1.2, -1010, 0x151b21);

  // --- Motel Strip: second motel, walkways, power lines -------------------
  addBox(solid, 17, 9, 36, 28, 4.5, -1500, 0x24161d);
  addBox(solid, 18, .4, 37, 27.8, 9.1, -1500, 0x0c0f14);
  for (let f = 0; f < 2; f++) {
    addBox(glow, .2, .26, 34, 19.32, 3.1 + f * 3.1, -1500, f ? 0xff2d8a : 0x50e4ff, 0);
    addBox(solid, 1.1, .15, 34, 19.9, 3.9 + f * 3.1, -1500, 0x3a2a30);
    for (let i = 0; i < 8; i++) addBox(solid, .12, 2.0, 1.6, 19.32, 1.3 + f * 3.1, -1516 + i * 4.4, i % 3 ? 0x171b22 : 0x2b1d24);
    for (let i = 0; i < 4; i++) addBox(glow, .1, 1.0, .24, 19.26, 2.4 + f * 3.1, -1510 + i * 9.4, f ? 0xffb03a : 0xff2d8a, 0);
  }
  addSign('STARLITE', 19.1, 12.5, -1478, 1, '#ff2d8a', 2.6, 8.0);
  addBillboard(['STARLITE', 'MOTEL // POOL', 'COLOR TV // ICE'], 18.9, 6.4, -1536, 1, '#ff2d8a', 7.2, 3.2);
  addBox(glow, 9, .1, 12, 26, .36, -1556, 0x1b8ea8, 0);
  addBox(solid, 10, .4, 13, 26, .2, -1556, 0x3a4750);

  // --- Mercado: produce stalls, awnings, string lights --------------------
  const awningColors = [0xb83a26, 0x2f6b4a, 0xc58a2a, 0x2c5f86];
  let stallIndex = 0;
  for (const side of [-1, 1]) {
    for (let z = -1682; z > -2120; z -= 34) {
      const x = side * 14.7;
      const c = awningColors[stallIndex++ % awningColors.length];
      addBox(solid, 3.8, 1.0, 2.4, x, .5, z, 0x2a2019);
      addBox(glow, 4.3, .16, 3.0, x, 2.85, z, c, 0);
      for (const dz of [-1.2, 1.2]) addBox(solid, .1, 2.4, .1, x - side * 1.7, 1.4, z + dz, 0x35302a);
      addBox(glow, 3.6, .14, .16, x - side * .3, 2.68, z + 1.25, 0xffc46b, 0);
      addBox(glow, .5, .35, .5, x, 1.35, z, 0xffb03a, 0);
      for (let i = 0; i < 3; i++) addBox(glow, .12, .12, .12, x - 1.5 + i * 1.5, 2.55, z + 1.35, 0xffd58a, 0);
      for (let i = 0; i < 3; i++) addBox(solid, .5, .28, .5, x - 1.1 + i * 1.1, 1.18, z + .2, [0x9c3b24, 0x496b2a, 0xb08a2c][i], .08);
    }
  }
  addSign('MERCADO', 15.2, 7.0, -1656, 1, '#ffb03a', 3.6, 5.4);
  addBillboard(['MERCADO', 'FRUTA // FLORES', 'ABIERTO TARDE'], 15.0, 4.6, -2078, 1, '#ffb03a', 7.2, 3.2);
  // Bulb strings zig-zagging over the boulevard.
  const bulbs = [];
  const bulbColors = [];
  const bulbWireMat = new THREE.LineBasicMaterial({ color: 0x2a241c, transparent: true, opacity: .8, depthWrite: false });
  for (const z of [-1710, -1880, -2040]) {
    const wire = [];
    for (let i = 0; i < 19; i++) {
      const t = i / 18;
      const x = -10.4 + t * 20.8;
      const y = 7.35 - Math.sin(t * Math.PI) * 2.15;
      wire.push(x, y, z);
      bulbs.push(x, y, z);
      const c = new THREE.Color(i % 3 === 0 ? 0xffd58a : i % 3 === 1 ? 0xffb03a : 0xff7b3d);
      bulbColors.push(c.r, c.g, c.b);
    }
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    group.add(new THREE.Line(wireGeo, bulbWireMat));
  }
  const bulbGeo = new THREE.BufferGeometry();
  bulbGeo.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3));
  bulbGeo.setAttribute('color', new THREE.Float32BufferAttribute(bulbColors, 3));
  const bulbPoints = new THREE.Points(bulbGeo, new THREE.PointsMaterial({
    size: .55, map: glowTexture(), vertexColors: true, transparent: true, opacity: .95,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
  }));
  group.add(bulbPoints);

  // --- Canyon: low hills, pines and a last-exit sign ----------------------
  addSign('CANYON', -18.4, 7.4, -2224, -1, '#8fb6ff', 3.2, 5.0);
  addBillboard(['CANYON EDGE', 'CITY LIMITS', 'TURN BACK // 2.6 KM'], 18.2, 5.8, -2350, 1, '#8fb6ff', 7.6, 3.5);
  for (let z = -2150; z > -2760; z -= 24) {
    for (const side of [-1, 1]) {
      addBox(glow, .14, .12, .42, side * 11.42, 1.02, z, 0xffc46b, 0);
    }
  }

  const hillGeo = new THREE.ConeGeometry(1, 1, 7, 2);
  const hills = new THREE.InstancedMesh(hillGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .98, metalness: 0 }), 22);
  hills.frustumCulled = false;
  const hillColor = new THREE.Color();
  const hm = new THREE.Matrix4();
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1;
    const h = rand(26, 62);
    const w = rand(48, 104);
    const z = -2100 - rand(0, 900);
    // Keep the ground circle outside the boulevard.
    const x = side * (24 + w * .92 + rand(0, 90));
    hm.compose(new THREE.Vector3(x, h / 2 - 6, z), new THREE.Quaternion(), new THREE.Vector3(w, h, w * rand(.8, 1.4)));
    hills.setMatrixAt(i, hm);
    hillColor.setHex(pick([0x1b211b, 0x23241c, 0x191d18, 0x2a261e]));
    hills.setColorAt(i, hillColor);
  }
  group.add(hills);

  const pineGeo = makePineGeometry();
  const pineCount = quality === 'low' ? 46 : 76;
  const pines = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), pineCount);
  pines.frustumCulled = false;
  for (let i = 0; i < pineCount; i++) {
    const side = i % 2 ? 1 : -1;
    const s = rand(.7, 1.35);
    hm.compose(
      new THREE.Vector3(side * rand(17.5, 46), 0, -2150 - rand(0, 720)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand(0, Math.PI * 2), 0)),
      new THREE.Vector3(s, s * rand(.85, 1.3), s)
    );
    pines.setMatrixAt(i, hm);
  }
  group.add(pines);

  // Power poles and sagging lines along the motel strip.
  const poleGeo = makePowerPoleGeometry();
  const poleList = [];
  for (let z = -1138; z > -1640; z -= 46) {
    for (const side of [-1, 1]) poleList.push({ side, z });
  }
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: .15 }), poleList.length);
  poles.frustumCulled = false;
  const poleM = new THREE.Matrix4();
  poleList.forEach((p, i) => {
    poleM.compose(new THREE.Vector3(p.side * 12.35, 0, p.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    poles.setMatrixAt(i, poleM);
  });
  group.add(poles);
  const powerSections = [];
  for (const side of [-1, 1]) {
    for (let z = -1138; z > -1640; z -= 46) {
      if (z - 46 <= -1640) continue;
      for (const [wx, wy] of [[-1.0, 7.85], [0, 7.85], [1.0, 7.85]]) {
        powerSections.push({ z0: z, z1: z - 46, x: side * 12.35 + wx, y: 7.3, sag: .55 });
      }
    }
  }
  group.add(makeWires(powerSections));

  // Parked cars in the front lots — colourful low-poly silhouettes.
  const carBodyGeo = boxAt(1.72, .52, 4.0, 0, .55, 0, 0xffffff);
  const carGlassGeo = boxAt(1.58, .44, 1.9, 0, 1.02, -.15, 0x0b0f14);
  const carSpots = [];
  for (const [side, z] of [
    [-1, -760], [-1, -800], [1, -820], [-1, -930], [1, -1000],
    [-1, -1200], [1, -1340], [-1, -1420], [1, -1600],
    [-1, -1700], [1, -1760], [-1, -1860], [1, -1970], [-1, -2050],
    [-1, -2300], [1, -2410]
  ]) carSpots.push({ x: side * (15.4 + rand(0, 1.2)), z, yaw: rand(-.12, .12) + (side < 0 ? Math.PI : 0) });
  const carBodies = new THREE.InstancedMesh(carBodyGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .55, metalness: .3 }), carSpots.length);
  const carGlass = new THREE.InstancedMesh(carGlassGeo, new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: .3, metalness: .4 }), carSpots.length);
  carBodies.frustumCulled = false;
  carGlass.frustumCulled = false;
  const carColor = new THREE.Color();
  const carM = new THREE.Matrix4();
  carSpots.forEach((c, i) => {
    carM.compose(new THREE.Vector3(c.x, 0, c.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, c.yaw, 0)), new THREE.Vector3(1, 1, 1));
    carBodies.setMatrixAt(i, carM);
    carGlass.setMatrixAt(i, carM);
    carColor.setHex(pick([0x7d1f24, 0x1d3f6b, 0x2c2f36, 0x8a7a3a, 0x23503f, 0x5d2a63, 0xa95722]));
    carBodies.setColorAt(i, carColor);
  });
  group.add(carBodies, carGlass);

  if (solid.length) group.add(new THREE.Mesh(mergeGeoms(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .18 })));
  if (glow.length) group.add(new THREE.Mesh(mergeGeoms(glow), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  return group;
}

export function createWorld(scene, quality = 'high') {
  const rng = mulberry32(0x5eed1337);
  const world = {
    startLights: null, pickups: [], flickers: [], obstacles: [],
    lampGlow: null, sky: null, finishZ: TRACK.finishZ, track: TRACK,
    districts: DISTRICTS, getDistrict: districtAt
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

  // Buildings — shaped by the neighbourhood they sit in.
  const buildingData = [];
  const skipZones = [[-235, 28], [-720, 28], [-866, 20], [-1270, 32], [-1500, 30], [-1810, 25], [-2260, 25]];
  for (const side of [-1, 1]) {
    let z = 42;
    while (z > -3620) {
      const d = districtAt(z);
      const frontage = rand(d.frontage[0], d.frontage[1]);
      const gap = rand(d.gap[0], d.gap[1]);
      const cz = z - frontage / 2;
      const skipped = rng() > d.density || skipZones.some(([sz, sw]) => Math.abs(cz - sz) < sw);
      if (!skipped) {
        const depth = rand(d.depth[0], d.depth[1]);
        let height = rand(d.height[0], d.height[1]);
        if (d.id === 'downtown' && rng() > .78) height += rand(18, 46);
        if (d.id === 'canyon') height = Math.min(height, 10);
        const front = rand(d.setback[0], d.setback[1]);
        const x = side * (front + depth / 2);
        buildingData.push({ x, z: cz, depth, frontage, height, side, front, district: d, color: pick(d.palette) });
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
        if (rng() > b.district.windowLit) continue;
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
    if (rng() > b.district.neon) continue;
    const n = rng() > .6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      strips.push({ x: b.side * (b.front - .02), y: 2.65 + i * .55, z: b.z + (rng() - .5) * b.frontage * .3, side: b.side, len: b.frontage * (.25 + rng() * .35), color: pick(b.district.neonColors) });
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
    if (rng() > b.district.roof || b.height < 16) continue;
    roofLights.push({ x: b.side * (b.front + .2), y: b.height - .5, z: b.z, side: b.side, len: b.frontage * .7, color: pick(b.district.neonColors) });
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
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampList.length);
  heads.frustumCulled = false;
  const poolGeo = new THREE.PlaneGeometry(9.5, 9.5);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: .19, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampList.length);
  pools.frustumCulled = false;
  const glowPositions = new Float32Array(lampList.length * 3);
  const glowColors = new Float32Array(lampList.length * 3);
  lampList.forEach((l, i) => {
    const x = l.side * 12.1;
    const yaw = l.side > 0 ? Math.PI : 0;
    const lc = new THREE.Color(districtAt(l.z).lamp);
    m4.compose(new THREE.Vector3(x, 0, l.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    lamps.setMatrixAt(i, m4);
    const hx = l.side * 10.0;
    m4.compose(new THREE.Vector3(hx, 8.36, l.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    heads.setMatrixAt(i, m4);
    heads.setColorAt(i, lc);
    e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(hx, .042, l.z), q, new THREE.Vector3(1, 1, 1));
    pools.setMatrixAt(i, m4);
    pools.setColorAt(i, lc);
    glowPositions[i * 3] = hx; glowPositions[i * 3 + 1] = 8.38; glowPositions[i * 3 + 2] = l.z;
    glowColors[i * 3] = lc.r; glowColors[i * 3 + 1] = lc.g; glowColors[i * 3 + 2] = lc.b;
  });
  scene.add(lamps, heads, pools);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPositions, 3));
  glowGeo.setAttribute('color', new THREE.BufferAttribute(glowColors, 3));
  const lampGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({
    size: 2.7, map: glowTexture(), color: 0xffffff, vertexColors: true, transparent: true, opacity: .62,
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
  scene.add(makeDistrictProps(rng, quality));

  // Overpasses
  for (const [z, lines] of [
    [-960, ['I-110 SOUTH', 'AUTO ROW EXIT', 'VERDUGO BLVD 1/2 MILE']],
    [-2160, ['CANYON EDGE', 'EXIT 27', 'VERDUGO CITY LIMITS']]
  ]) {
    const overpass = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 1.4, 9), new THREE.MeshStandardMaterial({ color: 0x2b3039, roughness: .86 }));
    deck.position.set(0, 9.1, z); overpass.add(deck);
    for (const x of [-14.5, 14.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, 9.1, 2.2), new THREE.MeshStandardMaterial({ color: 0x343942, roughness: .9 }));
      col.position.set(x, 4.55, z); overpass.add(col);
    }
    const signTex = makeRoadSignTexture(lines);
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

  const fogColor = new THREE.Color();
  world.update = (dt, time, camera) => {
    if (camera) {
      sky.position.set(camera.position.x, 0, camera.position.z);
      // Ease the haze toward whichever neighbourhood the player is in.
      const d = districtAt(camera.position.z);
      if (scene.fog) {
        scene.fog.density = damp(scene.fog.density, d.fogDensity, 1.2, dt);
        scene.fog.color.lerp(fogColor.setHex(d.fog), 1 - Math.exp(-1.4 * dt));
      }
    }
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
