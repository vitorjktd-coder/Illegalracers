import * as THREE from '../assets/three.module.min.js';
import {
  mergeGeoms, colorize, makeWheelGeometry, makeBlobShadowTexture, glowTexture,
  rand, pick
} from './utils.js';

// Player direction uses four northbound lanes; oncoming traffic uses three.
const SAME_LANES = [1.25, 3.75, 6.25, 8.75];
const ONCOMING_LANES = [-8.25, -4.95, -1.65];
const COLORS = [0xb9c0c8, 0x22262d, 0x7b1c22, 0x27384f, 0xd8c06a, 0x4b525c, 0xe1e5e9, 0x273f36, 0x6e4b37, 0x263345];

function makeTrafficGeometry() {
  const body = [];
  const add = (g, x, y, z) => { g.translate(x, y, z); body.push(g); };
  add(new THREE.BoxGeometry(1.82, .48, 4.15), 0, .56, 0);
  add(new THREE.BoxGeometry(1.68, .19, 1.16), 0, .86, -1.37);
  add(new THREE.BoxGeometry(1.62, .16, .92), 0, .84, 1.48);
  add(new THREE.BoxGeometry(1.88, .16, .18), 0, .48, -2.08);
  add(new THREE.BoxGeometry(1.86, .14, .16), 0, .48, 2.08);
  add(new THREE.BoxGeometry(1.55, .12, 3.2), 0, .31, 0);
  const bodyGeo = mergeGeoms(body);

  const cabinGeo = new THREE.BoxGeometry(1.46, .48, 1.88);
  cabinGeo.translate(0, 1.08, .12);

  const wheels = [];
  const wg = makeWheelGeometry(.31, .21);
  for (const [x, z] of [[-.83, -1.35], [.83, -1.35], [-.83, 1.35], [.83, 1.35]]) {
    const g = wg.clone();
    g.translate(x, .31, z);
    wheels.push(g);
  }
  const wheelGeo = mergeGeoms(wheels);

  const lights = [];
  for (const x of [-.58, .58]) {
    const g = new THREE.BoxGeometry(.42, .14, .045);
    g.translate(x, .69, -2.1);
    colorize(g, 0xfff1c9);
    lights.push(g);
    const r = new THREE.BoxGeometry(.46, .12, .045);
    r.translate(x, .69, 2.1);
    colorize(r, 0xff1838);
    lights.push(r);
  }
  const lightGeo = mergeGeoms(lights);
  return { bodyGeo, cabinGeo, wheelGeo, lightGeo };
}

export class TrafficSystem {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.count = quality === 'low' ? 14 : 20;
    this.cars = [];
    const geos = makeTrafficGeometry();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .52, roughness: .42, envMapIntensity: 1.1 });
    this.body = new THREE.InstancedMesh(geos.bodyGeo, bodyMat, this.count);
    this.body.frustumCulled = false;
    this.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x07111b, metalness: .82, roughness: .14, envMapIntensity: 1.7 });
    this.cabin = new THREE.InstancedMesh(geos.cabinGeo, cabinMat, this.count);
    this.cabin.frustumCulled = false;
    this.cabin.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .3 });
    this.wheels = new THREE.InstancedMesh(geos.wheelGeo, wheelMat, this.count);
    this.wheels.frustumCulled = false;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.lights = new THREE.InstancedMesh(geos.lightGeo, lightMat, this.count);
    this.lights.frustumCulled = false;
    this.lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const shadowGeo = new THREE.PlaneGeometry(2.3, 4.8);
    const shadowMat = new THREE.MeshBasicMaterial({ map: makeBlobShadowTexture(), transparent: true, opacity: .42, depthWrite: false });
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, this.count);
    this.shadows.frustumCulled = false;
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.glowPositions = new Float32Array(this.count * 6);
    this.glowColors = new Float32Array(this.count * 6);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(this.glowPositions, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(this.glowColors, 3));
    this.glow = new THREE.Points(gg, new THREE.PointsMaterial({
      size: 1.5, map: glowTexture(), vertexColors: true, transparent: true, opacity: .75,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
    }));
    this.glow.frustumCulled = false;

    this.group = new THREE.Group();
    this.group.add(this.body, this.cabin, this.wheels, this.lights, this.shadows, this.glow);
    this.scene.add(this.group);
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.scale = new THREE.Vector3(1, 1, 1);
    this.pos = new THREE.Vector3();
    this.color = new THREE.Color();
    this.visible = false;
    this.setVisible(false);
    this.reset(0);
  }

  setVisible(v) {
    this.visible = v;
    this.group.visible = v;
  }

  setQuality(q) {
    this.quality = q;
    // Keep the original instance count; low quality uses a shorter draw distance through fog.
  }

  makeCar(i, playerZ = 0, initial = false) {
    const oncoming = Math.random() < .4;
    const dir = oncoming ? -1 : 1;
    const lane = oncoming ? pick(ONCOMING_LANES) : pick(SAME_LANES);
    let z;
    if (initial) z = -170 - Math.random() * 760;
    else z = playerZ - rand(340, 820);
    const car = {
      x: lane + (Math.random() - .5) * .28,
      z,
      lane,
      dir,
      speed: oncoming ? rand(17, 26) : rand(11, 21),
      color: pick(COLORS),
      hit: 0,
      wobble: Math.random() * Math.PI * 2,
      vx: 0
    };
    this.cars[i] = car;
    this.color.setHex(car.color);
    this.body.setColorAt(i, this.color);
    this.body.instanceColor.needsUpdate = true;
  }

  reset(playerZ = 0) {
    this.cars.length = 0;
    for (let i = 0; i < this.count; i++) this.makeCar(i, playerZ, true);
    this.updateInstances(0, 0);
  }

  update(dt, playerZ, playerX = 0) {
    if (!this.visible) return;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c) continue;
      c.z += (c.dir === 1 ? -c.speed : c.speed) * dt;
      c.wobble += dt * 1.7;
      c.x += c.vx * dt;
      c.vx *= Math.exp(-2.6 * dt);
      c.hit = Math.max(0, c.hit - dt);
      if (c.hit > 0) c.speed += (10 - c.speed) * dt * .4;
      const tooFar = c.z < playerZ - 860 || c.z > playerZ + 170;
      if (tooFar) this.makeCar(i, playerZ, false);
    }
    this.updateInstances(dt, playerX);
  }

  updateInstances(dt, playerX) {
    const m4 = this.m4, q = this.q, e = this.e, s = this.scale, p = this.pos;
    for (let i = 0; i < this.count; i++) {
      const c = this.cars[i];
      if (!c) continue;
      const yaw = c.dir === 1 ? 0 : Math.PI;
      e.set(0, yaw, 0); q.setFromEuler(e);
      p.set(c.x, 0, c.z); s.set(1, 1, 1);
      m4.compose(p, q, s);
      this.body.setMatrixAt(i, m4);
      this.cabin.setMatrixAt(i, m4);
      this.wheels.setMatrixAt(i, m4);
      this.lights.setMatrixAt(i, m4);
      e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
      p.set(c.x, .026, c.z); s.set(1, 1, 1);
      m4.compose(p, q, s);
      this.shadows.setMatrixAt(i, m4);

      const fz = c.dir === 1 ? -2.12 : 2.12;
      for (let j = 0; j < 2; j++) {
        const gx = c.x + (j === 0 ? -.58 : .58);
        const idx = (i * 2 + j) * 3;
        this.glowPositions[idx] = gx;
        this.glowPositions[idx + 1] = .7;
        this.glowPositions[idx + 2] = c.z + fz;
        const cCol = c.dir === 1 ? [1, .09, .16] : [1, .9, .65];
        this.glowColors[idx] = cCol[0];
        this.glowColors[idx + 1] = cCol[1];
        this.glowColors[idx + 2] = cCol[2];
      }
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.cabin.instanceMatrix.needsUpdate = true;
    this.wheels.instanceMatrix.needsUpdate = true;
    this.lights.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.glow.geometry.attributes.position.needsUpdate = true;
    this.glow.geometry.attributes.color.needsUpdate = true;
  }

  hit(car, side = 1) {
    car.hit = 1.8;
    car.vx += side * rand(2.5, 6);
    car.speed *= .38;
    car.z += side * .15;
  }

  resetCar(car) {
    car.speed = car.dir === 1 ? rand(11, 21) : rand(17, 26);
    car.hit = 0;
    car.vx = 0;
  }
}
