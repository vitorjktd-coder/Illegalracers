import * as THREE from 'three';
import { makeSpriteTexture, circleTexture, rand } from './utils.js';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.smokeTex = makeSpriteTexture('smoke');
    this.glowTex = makeSpriteTexture('glow');
    this.bloodTex = makeSpriteTexture('blood');
    this.holeTex = circleTexture('rgba(12,10,8,0.92)');
    this.smokePool = this.makePool(70, this.smokeTex, false);
    this.glowPool = this.makePool(55, this.glowTex, true);
    this.bloodPool = this.makePool(34, this.bloodTex, false);
    this.holes = [];
    this.casings = [];
    this.lights = [];
    this.debrisPool = [];
    this.buildDebris();
    this.shockwave = null;
  }

  makePool(count, map, additive) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: 0, fog: true });
      const s = new THREE.Sprite(mat);
      s.visible = false; s.renderOrder = 3;
      this.scene.add(s);
      arr.push({ sprite: s, active: false, life: 0, max: 1, vel: new THREE.Vector3(), grav: 0, fade: 1, grow: 0, baseOpacity: 1 });
    }
    return arr;
  }

  getFrom(pool, pos, scale, life, opacity, color) {
    let p = pool.find(x => !x.active);
    if (!p) p = pool.reduce((a, b) => a.life < b.life ? a : b);
    p.active = true;
    p.life = life; p.max = life;
    p.sprite.visible = true;
    p.sprite.position.copy(pos);
    p.sprite.scale.setScalar(scale);
    p.sprite.material.opacity = opacity;
    p.sprite.material.rotation = rand(0, Math.PI * 2);
    p.sprite.material.color.set(color || 0xffffff);
    p.baseScale = scale;
    p.baseOpacity = opacity;
    p.vel.set(0, 0, 0);
    p.grav = 0;
    p.grow = 0;
    p.fade = 1;
    return p;
  }

  impact(pos, normal, kind = 'dirt', distance = 0) {
    const n = normal || new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 3; i++) {
      const p = this.getFrom(this.smokePool, pos, rand(.16, .36), rand(.5, 1.1), .38, kind === 'metal' ? 0xb0ada2 : 0x9b947e);
      p.vel.set(n.x * rand(.2, .9) + rand(-.4, .4), n.y * rand(.2, 1) + rand(0, .8), n.z * rand(.2, .9) + rand(-.4, .4));
      p.grav = -1.2; p.grow = rand(.5, 1.2); p.fade = 1.6;
    }
    for (let i = 0; i < (kind === 'metal' ? 5 : 3); i++) {
      const p = this.getFrom(this.glowPool, pos, rand(.035, .10), rand(.12, .34), .95, kind === 'metal' ? 0xffd49a : 0xcfb07a);
      p.vel.set(rand(-2.5, 2.5), rand(.5, 4), rand(-2.5, 2.5)); p.grav = -9; p.fade = 2;
    }
    if (kind === 'blood') {
      for (let i = 0; i < 4; i++) {
        const p = this.getFrom(this.bloodPool, pos, rand(.06, .17), rand(.3, .7), .8);
        p.vel.set(rand(-1, 1), rand(0, 2), rand(-1, 1)); p.grav = -7; p.fade = 1;
      }
    }
    if (kind !== 'water') this.bulletHole(pos, n);
    if (kind === 'metal' && Math.random() < .35) this.sparkBurst(pos, n);
  }

  sparkBurst(pos, normal) {
    for (let i = 0; i < 7; i++) {
      const p = this.getFrom(this.glowPool, pos, rand(.025, .07), rand(.2, .5), .9, 0xffc86a);
      p.vel.set(normal.x * rand(.5, 2) + rand(-2, 2), normal.y * rand(.5, 2) + rand(.5, 3), normal.z * rand(.5, 2) + rand(-2, 2));
      p.grav = -8; p.fade = 2;
    }
  }

  blood(pos, dir) {
    for (let i = 0; i < 7; i++) {
      const p = this.getFrom(this.bloodPool, pos, rand(.06, .20), rand(.3, .8), .9);
      p.vel.set(dir.x * rand(1, 3) + rand(-1.2, 1.2), rand(.2, 2.4), dir.z * rand(1, 3) + rand(-1.2, 1.2));
      p.grav = -8; p.fade = 1;
    }
  }

  muzzle(pos, dir) {
    const p = this.getFrom(this.glowPool, pos, .55, .075, 1, 0xffd08a);
    p.vel.copy(dir).multiplyScalar(1.5);
    p.fade = 0;
    const s = this.getFrom(this.smokePool, pos, .12, .7, .32, 0xcbc4af);
    s.vel.copy(dir).multiplyScalar(.5); s.vel.y += .35; s.grow = 1.3; s.fade = 1.2;
    const light = new THREE.PointLight(0xffb85c, 8, 14, 2);
    light.position.copy(pos);
    this.scene.add(light);
    this.lights.push({ light, life: .09, max: .09, intensity: 8 });
  }

  explosion(pos, radius = 8) {
    for (let i = 0; i < 10; i++) {
      const p = this.getFrom(this.smokePool, pos, rand(.5, 1.3), rand(1.2, 2.8), .5, i < 4 ? 0x8b7e68 : 0x6a655a);
      p.vel.set(rand(-1.6, 1.6), rand(.6, 3.2), rand(-1.6, 1.6)); p.grav = .25; p.grow = 2.6; p.fade = 1.3;
    }
    for (let i = 0; i < 20; i++) {
      const p = this.getFrom(this.glowPool, pos, rand(.06, .22), rand(.25, .8), 1, i % 3 ? 0xffb24a : 0xffe6ac);
      p.vel.set(rand(-9, 9), rand(2, 12), rand(-9, 9)); p.grav = -10; p.fade = 2;
    }
    for (let i = 0; i < 7; i++) this.debris(pos, rand(-5, 5), rand(3, 9), rand(-5, 5));
    const light = new THREE.PointLight(0xffa040, 60, 40, 2);
    light.position.copy(pos);
    this.scene.add(light);
    this.lights.push({ light, life: .5, max: .5, intensity: 60 });
    const geo = new THREE.RingGeometry(.1, .2, 24);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.copy(pos); ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.shockwave = { mesh: ring, life: .7, max: .7, radius };
  }

  bulletHole(pos, normal) {
    if (this.holes.length > 55) {
      const old = this.holes.shift();
      this.scene.remove(old.mesh);
      old.mesh.geometry.dispose(); old.mesh.material.dispose();
    }
    const geo = new THREE.PlaneGeometry(.10, .10);
    const mat = new THREE.MeshBasicMaterial({ map: this.holeTex, transparent: true, depthWrite: false, opacity: .8, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos).addScaledVector(normal, 0.02);
    m.lookAt(pos.clone().add(normal));
    m.rotateZ(rand(0, Math.PI * 2));
    m.renderOrder = 2;
    this.scene.add(m);
    this.holes.push({ mesh: m, life: 24 });
  }

  buildDebris() {
    const geo = new THREE.BoxGeometry(.09, .05, .16);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xb28a3f, metalness: .8, roughness: .4 });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; this.scene.add(m);
      this.casings.push({ mesh: m, active: false, life: 0, vel: new THREE.Vector3(), spin: new THREE.Vector3() });
    }
    const dgeo = new THREE.BoxGeometry(1, 1, 1);
    const dmat = new THREE.MeshStandardMaterial({ color: 0x5d523c, roughness: .9 });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(dgeo, dmat);
      m.visible = false; this.scene.add(m);
      this.debrisPool.push({ mesh: m, active: false, life: 0, vel: new THREE.Vector3(), scale: 1 });
    }
  }

  casing(pos, right) {
    const c = this.casings.find(x => !x.active);
    if (!c) return;
    c.active = true; c.life = 2.2; c.mesh.visible = true;
    c.mesh.position.copy(pos);
    c.mesh.scale.setScalar(rand(.7, 1.2));
    c.vel.set(right.x * rand(1, 2.6), rand(1.6, 3), right.z * rand(1, 2.6));
    c.spin.set(rand(-14, 14), rand(-14, 14), rand(-14, 14));
  }

  debris(pos, vx, vy, vz) {
    const d = this.debrisPool.find(x => !x.active);
    if (!d) return;
    d.active = true; d.life = rand(1.4, 2.8);
    d.mesh.visible = true;
    d.mesh.position.copy(pos);
    d.scale = rand(.2, .6);
    d.mesh.scale.set(d.scale, d.scale * rand(.4, 1.2), d.scale);
    d.vel.set(vx, vy, vz);
    d.mesh.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
  }

  reset() {
    for (const pool of [this.smokePool, this.glowPool, this.bloodPool]) {
      for (const p of pool) { p.active = false; p.life = 0; p.sprite.visible = false; p.sprite.material.opacity = 0; }
    }
    for (const h of this.holes) { this.scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose(); }
    this.holes = [];
    for (const c of this.casings) { c.active = false; c.mesh.visible = false; }
    for (const d of this.debrisPool) { d.active = false; d.mesh.visible = false; }
    for (const l of this.lights) { this.scene.remove(l.light); l.light.dispose(); }
    this.lights = [];
    if (this.shockwave) { this.scene.remove(this.shockwave.mesh); this.shockwave.mesh.geometry.dispose(); this.shockwave.mesh.material.dispose(); this.shockwave = null; }
  }

  update(dt) {
    for (const pool of [this.smokePool, this.glowPool, this.bloodPool]) {
      for (const p of pool) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) { p.active = false; p.sprite.visible = false; continue; }
        p.vel.y += p.grav * dt;
        p.sprite.position.addScaledVector(p.vel, dt);
        if (p.grow) p.sprite.scale.setScalar(p.baseScale * (1 + p.grow * (1 - p.life / p.max)));
        const k = Math.max(0, p.life / p.max);
        p.sprite.material.opacity = p.baseOpacity * Math.pow(k, p.fade);
      }
    }
    for (const h of this.holes) {
      h.life -= dt;
      if (h.life <= 0) { this.scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose(); }
    }
    this.holes = this.holes.filter(h => h.life > 0);
    for (const c of this.casings) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) { c.active = false; c.mesh.visible = false; continue; }
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
      if (c.mesh.position.y < 0) { c.mesh.position.y = 0; c.vel.y *= -.3; c.vel.x *= .5; c.vel.z *= .5; }
    }
    for (const d of this.debrisPool) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) { d.active = false; d.mesh.visible = false; continue; }
      d.vel.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += dt * 5; d.mesh.rotation.z += dt * 3;
      if (d.mesh.position.y < 0) { d.mesh.position.y = 0; d.vel.y *= -.35; d.vel.x *= .6; d.vel.z *= .6; }
    }
    for (const l of this.lights) {
      l.life -= dt;
      l.light.intensity = l.intensity * Math.max(0, l.life / l.max);
      if (l.life <= 0) { this.scene.remove(l.light); l.light.dispose(); }
    }
    this.lights = this.lights.filter(l => l.life > 0);
    if (this.shockwave) {
      const s = this.shockwave;
      s.life -= dt;
      const k = 1 - s.life / s.max;
      s.mesh.scale.setScalar(1 + k * s.radius * 2.5);
      s.mesh.material.opacity = .65 * (1 - k);
      if (s.life <= 0) { this.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); this.shockwave = null; }
    }
  }
}
