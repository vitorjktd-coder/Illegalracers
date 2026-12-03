import * as THREE from 'three';
import { clamp, damp, rand } from './utils.js';

const G = 9.81;
const UP = new THREE.Vector3(0, 1, 0);

export class ProjectileManager {
  constructor(world, enemies, effects, audio, camera) {
    this.world = world;
    this.enemies = enemies;
    this.effects = effects;
    this.audio = audio;
    this.camera = camera;
    this.projectiles = [];
    this.timeScale = 1;
    this.cinematic = null;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.onHit = null;
    this.onImpact = null;
    this.onCinematicStart = null;
    this.onCinematicImpact = null;
    this.onCinematicEnd = null;
    this.onDestructible = null;
    this.createBulletPool();
  }

  createBulletPool() {
    const geo = new THREE.SphereGeometry(.045, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd28a });
    this.bulletVisuals = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.world.scene.add(mesh);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
      const trailMat = new THREE.LineBasicMaterial({ color: 0xffd08a, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false });
      const trail = new THREE.Line(trailGeo, trailMat);
      trail.visible = false; trail.frustumCulled = false;
      this.world.scene.add(trail);
      this.bulletVisuals.push({ mesh, trail });
    }
    this.visualIndex = 0;
  }

  fire(opts) {
    const { origin, direction, weapon, zeroRange = 300, wind = new THREE.Vector3(), spread = 0, cinematicEnabled = true } = opts;
    const dir = direction.clone().normalize();
    // ballistic compensation for the selected zero distance
    const v = weapon.muzzle;
    const angle = Math.atan2(G * zeroRange, 2 * v * v);
    const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
    if (right.lengthSq() < .01) right.set(1, 0, 0);
    dir.applyAxisAngle(right, angle);
    if (spread > 0) {
      dir.x += rand(-spread, spread);
      dir.y += rand(-spread, spread) * .8;
      dir.z += rand(-spread, spread);
      dir.normalize();
    }
    const start = origin.clone();
    const p = {
      pos: start.clone(), prev: start.clone(), vel: dir.clone().multiplyScalar(v),
      dir: dir.clone(), weapon, life: 5, dist: 0, maxDist: 1000,
      start: start.clone(), hit: false, cinematic: false, targetDist: 999,
      visuallyActive: false, visual: null, zeroRange
    };
    if (cinematicEnabled) {
      const hit = this.enemies.raycastEnemies(start, start.clone().addScaledVector(dir, 520));
      if (hit && hit.dist > 68) {
        const worldHit = this.world.raycastWorld(start, hit.point);
        if (!worldHit || worldHit.dist > hit.dist - .6) {
          p.cinematic = true; p.targetDist = hit.dist;
        }
      }
    }
    this.projectiles.push(p);
    // subtle puff at origin
    this.effects.impact(start.clone().addScaledVector(dir, .4), dir.clone().negate(), 'dirt');
    return p;
  }

  startCinematic(p) {
    if (this.cinematic) return;
    const visual = this.bulletVisuals[this.visualIndex++ % this.bulletVisuals.length];
    visual.mesh.visible = true;
    visual.trail.visible = true;
    p.visual = visual; p.visuallyActive = true;
    const dir = p.dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    this.cinematic = {
      p, state: 'follow', timer: 0, impactTimer: 0, impactPoint: null,
      camPos: p.pos.clone().addScaledVector(dir, -4).addScaledVector(side, 2).add(UP.clone().multiplyScalar(.8)),
      look: p.pos.clone()
    };
    this.onCinematicStart?.(p);
  }

  impact(p, hit, kind) {
    p.hit = true;
    p.life = 0;
    const shotDist = Math.max(p.dist, p.start.distanceTo(p.pos));
    const isCinematic = this.cinematic && this.cinematic.p === p;
    if (kind === 'enemy') {
      const res = hit;
      const damage = p.weapon.damage * (res.mult || 1) * (res.dist > 450 ? .92 : 1);
      const result = this.enemies.hitEnemy(res.enemy, damage, res.part, res.point, p.dir);
      this.audio.hitmarker(result?.head);
      this.onHit?.(result, { projectile: p, hit: res, dist: shotDist });
      if (isCinematic) {
        this.cinematic.state = 'impact';
        this.cinematic.impactTimer = 1.15;
        this.cinematic.impactPoint = res.point.clone();
        this.cinematic.result = result;
        this.audio.killConfirm();
        this.onCinematicImpact?.(result, shotDist, p);
      }
      return;
    }
    if (kind === 'destructible') {
      const d = hit.destructible;
      const destroyed = this.onDestructible?.(d, p.weapon.damage, hit.point, p.dir) || false;
      this.effects.impact(hit.point, hit.normal, d.type === 'crate' ? 'dirt' : 'metal', shotDist);
      this.audio.impact(shotDist);
      if (isCinematic) {
        this.cinematic.state = 'impact';
        this.cinematic.impactTimer = 1.0;
        this.cinematic.impactPoint = hit.point.clone();
        this.onCinematicImpact?.({ killed: false, destructible: destroyed }, shotDist, p);
      } else {
        this.onImpact?.({ type: 'destructible', hit, projectile: p });
      }
      return;
    }
    // terrain / structure
    const effKind = hit.type === 'water' ? 'water' : hit.type === 'terrain' ? 'dirt' : 'metal';
    this.effects.impact(hit.point, hit.normal, effKind, shotDist);
    this.audio.impact(shotDist);
    this.onImpact?.({ type: hit.type, hit, projectile: p, dist: shotDist });
    if (isCinematic) {
      this.cinematic.state = 'impact';
      this.cinematic.impactTimer = .85;
      this.cinematic.impactPoint = hit.point.clone();
      this.onCinematicImpact?.(null, shotDist, p);
    }
  }

  update(dt) {
    const activeCin = !!this.cinematic;
    this.timeScale = this.cinematic ? (this.cinematic.state === 'follow' ? .18 : .24) : 1;
    for (const p of [...this.projectiles]) {
      if (p.dead) continue;
      p.life -= dt;
      if (p.life <= 0) { this.disposeProjectile(p); continue; }
      if (p.hit) { this.disposeProjectile(p); continue; }

      let moveDt = dt;
      if (this.cinematic && this.cinematic.p === p) {
        moveDt = dt * (this.cinematic.state === 'follow' ? .18 : 0);
      }
      const speedFactor = moveDt;
      p.prev.copy(p.pos);
      p.vel.y -= G * speedFactor;
      p.vel.addScaledVector(this.world.wind, speedFactor * 1.15);
      const next = p.pos.clone().addScaledVector(p.vel, speedFactor);
      const segLen = next.distanceTo(p.pos);
      if (segLen < .0001) continue;

      const end = next.clone();
      const eHit = this.enemies.raycastEnemies(p.pos, end);
      const wHit = this.world.raycastWorld(p.pos, end);
      let hit = null, kind = null;
      if (eHit && (!wHit || eHit.dist < wHit.dist)) { hit = eHit; kind = 'enemy'; }
      else if (wHit) {
        hit = wHit; kind = wHit.destructible ? 'destructible' : 'world';
      }
      p.dist += segLen;
      if (hit) {
        p.pos.copy(hit.point);
        this.impact(p, hit, kind);
        if (p.visual && this.cinematic) { this.cinematic.impactPoint = hit.point.clone(); }
        continue;
      }
      p.pos.copy(next);
      // update visual / cinematic follow
      if (this.cinematic && this.cinematic.p === p) {
        const c = this.cinematic;
        const v = p.visual;
        if (v) {
          v.mesh.position.copy(p.pos);
          v.mesh.visible = c.state === 'follow';
          const arr = v.trail.geometry.attributes.position.array;
          arr[0] = p.pos.x - p.dir.x * 1.5; arr[1] = p.pos.y - p.dir.y * 1.5; arr[2] = p.pos.z - p.dir.z * 1.5;
          arr[3] = p.pos.x; arr[4] = p.pos.y; arr[5] = p.pos.z;
          v.trail.geometry.attributes.position.needsUpdate = true;
          v.trail.visible = c.state === 'follow';
        }
        if (c.state === 'follow' && p.dist > Math.min(p.targetDist * .55, p.targetDist - 8) && p.dist > 40) {
          // already following
        }
      } else if (p.cinematic && !activeCin && !this.cinematic && p.dist > Math.min(p.targetDist * .55, p.targetDist - 8) && p.dist > 42) {
        this.startCinematic(p);
      }
      if (p.dist > p.maxDist) { this.disposeProjectile(p); }
    }
    this.projectiles = this.projectiles.filter(p => !p.dead);

    if (this.cinematic) {
      const c = this.cinematic;
      c.timer += dt;
      const p = c.p;
      if (c.state === 'follow') {
        const dir = p.vel.clone().normalize();
        const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
        const desired = p.pos.clone()
          .addScaledVector(dir, -3.2)
          .addScaledVector(side, 1.65)
          .addScaledVector(UP, .55);
        const ground = this.world.heightAt(desired.x, desired.z) + .45;
        if (desired.y < ground) desired.y = ground;
        c.camPos.lerp(desired, 1 - Math.exp(-dt * 7));
        const lookTarget = p.pos.clone().addScaledVector(dir, 9);
        c.look.lerp(lookTarget, 1 - Math.exp(-dt * 9));
        if (c.timer > 4.2 || p.dist > p.targetDist + 45) {
          c.state = 'impact'; c.impactTimer = .8; c.impactPoint = p.pos.clone();
        }
      } else {
        c.impactTimer -= dt;
        if (c.impactPoint) {
          c.look.lerp(c.impactPoint, 1 - Math.exp(-dt * 7));
          const orbit = c.timer * .9;
          const desired = c.impactPoint.clone().add(new THREE.Vector3(Math.cos(orbit) * 4.2, 1.6, Math.sin(orbit) * 4.2));
          const ground = this.world.heightAt(desired.x, desired.z) + .35;
          if (desired.y < ground) desired.y = ground;
          c.camPos.lerp(desired, 1 - Math.exp(-dt * 5));
        }
        if (c.impactTimer <= 0) this.endCinematic();
      }
    }
  }

  disposeProjectile(p) {
    p.dead = true;
    if (p.visual) {
      p.visual.mesh.visible = false;
      p.visual.trail.visible = false;
      if (this.cinematic && this.cinematic.p === p && this.cinematic.state === 'follow') {
        // don't abruptly cut; trigger impact hold
      }
      p.visual = null;
    }
    if (this.cinematic && this.cinematic.p === p) {
      if (this.cinematic.state === 'follow') {
        this.cinematic.state = 'impact'; this.cinematic.impactTimer = .55; this.cinematic.impactPoint = p.pos.clone();
      }
    }
  }

  endCinematic() {
    if (this.cinematic?.p?.visual) {
      this.cinematic.p.visual.mesh.visible = false;
      this.cinematic.p.visual.trail.visible = false;
    }
    this.cinematic = null;
    this.timeScale = 1;
    this.onCinematicEnd?.();
  }

  cancelCinematic() {
    if (!this.cinematic) return;
    this.endCinematic();
  }

  getCameraOverride() {
    if (!this.cinematic) return null;
    return { pos: this.cinematic.camPos, look: this.cinematic.look };
  }

  reset() {
    for (const p of this.projectiles) if (p.visual) { p.visual.mesh.visible = false; p.visual.trail.visible = false; }
    this.projectiles = [];
    this.cinematic = null;
    this.timeScale = 1;
  }
}
