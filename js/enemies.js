import * as THREE from 'three';
import { clamp, damp, dist2, rand, raySphere, smoothstep } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);

const ROLE_STYLE = {
  guard: { uniform: 0x536044, helmet: 0x3b4631, gear: 0x2d3228, skin: 0x9a7a5c },
  commander: { uniform: 0x3a4032, helmet: 0x6e2f26, gear: 0x282b22, skin: 0x9c7e62 },
  officer: { uniform: 0x42493a, helmet: 0x272b24, gear: 0x2b2f26, skin: 0x916f53 },
  sniper: { uniform: 0x404c36, helmet: 0x34412e, gear: 0x2b3527, skin: 0x947357 }
};

let GEO = null;
function geometries() {
  if (GEO) return GEO;
  GEO = {
    torso: new THREE.BoxGeometry(.46, .62, .27),
    hip: new THREE.BoxGeometry(.36, .22, .25),
    head: new THREE.BoxGeometry(.24, .26, .24),
    helmet: new THREE.SphereGeometry(.155, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    arm: new THREE.BoxGeometry(.115, .52, .13),
    leg: new THREE.BoxGeometry(.155, .64, .16),
    boot: new THREE.BoxGeometry(.17, .13, .27),
    pack: new THREE.BoxGeometry(.32, .36, .16),
    rifle: new THREE.BoxGeometry(.055, .07, .78),
    barrel: new THREE.CylinderGeometry(.018, .022, .44, 6),
    scope: new THREE.CylinderGeometry(.028, .028, .18, 8),
    hat: new THREE.CylinderGeometry(.02, .14, .06, 8),
    vest: new THREE.BoxGeometry(.48, .42, .30)
  };
  return GEO;
}

export class EnemyManager {
  constructor(world, effects, audio) {
    this.world = world;
    this.effects = effects;
    this.audio = audio;
    this.enemies = [];
    this.player = null;
    this.onKill = null;
    this.onAlarm = null;
    this.onSpot = null;
    this.alarm = false;
    this.alertTimer = 0;
    this.aiAccum = 0;
    this.tracers = [];
    this.buildTracers();
    this.detection = 0;
    this.aliveCount = 0;
    this.killed = 0;
  }

  buildTracers() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.LineBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0, depthWrite: false });
      const line = new THREE.Line(geo.clone(), mat);
      line.frustumCulled = false; line.visible = false;
      this.world.scene.add(line);
      this.tracers.push({ line, life: 0, max: .18 });
    }
  }

  spawn(list, player) {
    this.clear();
    this.player = player;
    for (const data of list) this.createEnemy(data);
    this.aliveCount = this.enemies.length;
    this.alarm = false; this.alertTimer = 0;
    this.detection = 0;
    this.killed = 0;
  }

  clear() {
    for (const e of this.enemies) {
      this.world.root.remove(e.group);
      e.targetMarker && this.world.removeMarker(e.targetMarker);
    }
    this.enemies = [];
    for (const t of this.tracers) { t.line.visible = false; t.life = 0; }
  }

  createEnemy(data) {
    const role = data.role || 'guard';
    const style = ROLE_STYLE[role] || ROLE_STYLE.guard;
    const g = geometries();
    const group = new THREE.Group();
    const uniformMat = new THREE.MeshStandardMaterial({ color: style.uniform, roughness: .96 });
    const gearMat = new THREE.MeshStandardMaterial({ color: style.gear, roughness: .9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: style.skin, roughness: .85 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: style.helmet, roughness: .85 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x151714, roughness: .5, metalness: .45 });

    const torso = new THREE.Mesh(g.torso, uniformMat); torso.position.y = 1.2; torso.castShadow = true; group.add(torso);
    const vest = new THREE.Mesh(g.vest, gearMat); vest.position.y = 1.2; group.add(vest);
    const hip = new THREE.Mesh(g.hip, uniformMat); hip.position.y = .9; group.add(hip);
    const pack = new THREE.Mesh(g.pack, gearMat); pack.position.set(0, 1.23, .22); group.add(pack);
    const headGroup = new THREE.Group(); headGroup.position.y = 1.67; group.add(headGroup);
    const head = new THREE.Mesh(g.head, skinMat); headGroup.add(head);
    const helmet = new THREE.Mesh(g.helmet, helmetMat); helmet.position.y = .06; headGroup.add(helmet);
    if (role === 'commander') {
      const beret = new THREE.Mesh(g.hat, new THREE.MeshStandardMaterial({ color: 0x742d25, roughness: .9 }));
      beret.position.y = .14; beret.rotation.z = -.18; headGroup.add(beret);
    } else if (role === 'officer') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.3, .07, .3), helmetMat);
      cap.position.y = .13; headGroup.add(cap);
      const peak = new THREE.Mesh(new THREE.BoxGeometry(.28, .025, .12), blackMat); peak.position.set(0, .11, -.19); headGroup.add(peak);
    } else if (role === 'sniper') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(.19, .28, 6), new THREE.MeshStandardMaterial({ color: 0x39452f, roughness: 1 }));
      hood.position.y = .12; hood.rotation.y = .4; headGroup.add(hood);
    }
    // legs
    const legL = new THREE.Group(); legL.position.set(-.12, .88, 0); group.add(legL);
    const legR = new THREE.Group(); legR.position.set(.12, .88, 0); group.add(legR);
    const legLMesh = new THREE.Mesh(g.leg, uniformMat); legLMesh.position.y = -.33; legL.add(legLMesh);
    const legRMesh = new THREE.Mesh(g.leg, uniformMat); legRMesh.position.y = -.33; legR.add(legRMesh);
    const bootL = new THREE.Mesh(g.boot, blackMat); bootL.position.set(0, -.67, -.05); legL.add(bootL);
    const bootR = new THREE.Mesh(g.boot, blackMat); bootR.position.set(0, -.67, -.05); legR.add(bootR);
    // arms
    const armL = new THREE.Group(); armL.position.set(-.29, 1.44, 0); group.add(armL);
    const armR = new THREE.Group(); armR.position.set(.29, 1.44, 0); group.add(armR);
    const armLMesh = new THREE.Mesh(g.arm, uniformMat); armLMesh.position.y = -.23; armL.add(armLMesh);
    const armRMesh = new THREE.Mesh(g.arm, uniformMat); armRMesh.position.y = -.23; armR.add(armRMesh);
    const handL = new THREE.Mesh(new THREE.BoxGeometry(.09, .1, .1), skinMat); handL.position.y = -.52; armL.add(handL);
    const handR = new THREE.Mesh(new THREE.BoxGeometry(.09, .1, .1), skinMat); handR.position.y = -.52; armR.add(handR);
    // rifle held forward
    const rifleGroup = new THREE.Group(); rifleGroup.position.set(.13, 1.23, -.12); group.add(rifleGroup);
    const rifle = new THREE.Mesh(g.rifle, blackMat); rifle.rotation.x = .08; rifleGroup.add(rifle);
    const barrel = new THREE.Mesh(g.barrel, blackMat); barrel.rotation.x = Math.PI / 2; barrel.position.z = -.55; rifleGroup.add(barrel);
    const scope = new THREE.Mesh(g.scope, blackMat); scope.rotation.x = Math.PI / 2; scope.position.set(0, .06, -.12); rifleGroup.add(scope);
    if (role === 'sniper') {
      rifleGroup.position.set(.18, 1.38, -.18);
      armL.rotation.x = -1.3; armR.rotation.x = -1.25;
    }
    // spawn
    const baseY = data.tower ? this.world.heightAt(data.pos[0], data.pos[1]) + 5.2 : this.world.heightAt(data.pos[0], data.pos[1]);
    group.position.set(data.pos[0], baseY, data.pos[1]);
    this.world.root.add(group);

    const enemy = {
      id: data.id || null, role, data, group, headGroup, legL, legR, armL, armR, rifleGroup, headMat: skinMat,
      baseY, x: data.pos[0], z: data.pos[1],
      patrol: data.patrol || null, waypoint: 0, waitT: rand(1, 4), speed: data.speed || 1.25,
      stationary: !!data.stationary || !data.patrol,
      yaw: rand(-Math.PI, Math.PI), targetYaw: 0,
      state: 'patrol', awareness: 0, alertT: 0, lastKnown: new THREE.Vector3(),
      health: role === 'commander' ? 135 : role === 'officer' ? 110 : role === 'sniper' ? 85 : 100,
      maxHealth: role === 'commander' ? 135 : role === 'officer' ? 110 : role === 'sniper' ? 85 : 100,
      alive: true, deathT: 0, walkPhase: rand(0, 6.28), fireT: rand(1, 3), aimT: 0,
      name: data.name || null, target: !!data.target, tower: !!data.tower,
      flashT: 0, hitFlash: 0
    };
    if (enemy.target) {
      enemy.targetMarker = this.world.addMarker(new THREE.Vector3(enemy.x, baseY + 2.55, enemy.z), 0xf0a62c, 1.2);
    }
    this.enemies.push(enemy);
    return enemy;
  }

  getHitSpheres(e) {
    const bx = e.group.position.x, by = e.group.position.y, bz = e.group.position.z;
    return [
      { part: 'head', center: new THREE.Vector3(bx, by + 1.7, bz), radius: .205, mult: 3.4 },
      { part: 'body', center: new THREE.Vector3(bx, by + 1.23, bz), radius: .34, mult: 1.0 },
      { part: 'body', center: new THREE.Vector3(bx, by + .9, bz), radius: .28, mult: .9 },
      { part: 'legs', center: new THREE.Vector3(bx, by + .48, bz), radius: .28, mult: .62 }
    ];
  }

  raycastEnemies(p0, p1) {
    let best = null;
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const s of this.getHitSpheres(e)) {
        const t = raySphere(p0, p1, s.center, s.radius);
        if (t !== null && (!best || t < best.t)) {
          best = { t, enemy: e, part: s.part, mult: s.mult, point: p0.clone().addScaledVector(dir, t), dist: len * t };
        }
      }
    }
    return best;
  }

  hitEnemy(enemy, damage, part, point, dir) {
    if (!enemy.alive) return null;
    enemy.health -= damage;
    enemy.hitFlash = .16;
    enemy.awareness = 1;
    if (enemy.state !== 'alert') this.setAlert(enemy, this.player.pos);
    this.effects.blood(point, dir);
    const head = part === 'head';
    if (enemy.health <= 0) {
      this.kill(enemy, part);
      return { killed: true, head, enemy };
    }
    // wounded reaction
    enemy.state = 'alert'; enemy.lastKnown.copy(this.player.pos); enemy.alertT = 25;
    return { killed: false, head, enemy };
  }

  kill(enemy, part) {
    if (!enemy.alive) return;
    enemy.alive = false;
    enemy.state = 'dead';
    enemy.deathT = 0;
    enemy.deathHead = part === 'head';
    enemy.fallDir = rand(0, 1) > .5 ? 1 : -1;
    if (enemy.targetMarker) { this.world.removeMarker(enemy.targetMarker); enemy.targetMarker = null; }
    this.aliveCount = Math.max(0, this.aliveCount - 1);
    this.killed++;
    this.onKill?.(enemy);
  }

  setAlert(enemy, pos) {
    enemy.state = 'alert';
    enemy.awareness = 1;
    enemy.alertT = 26;
    enemy.lastKnown.copy(pos);
    if (!this.alarm) {
      this.alarm = true;
      this.audio.alert();
      this.onAlarm?.();
    }
  }

  onGunshot(pos, playerPos, radius = 130) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z);
      if (d < radius) {
        const strength = 1 - clamp(d / radius, 0, 1);
        if (e.state !== 'alert') {
          e.state = 'suspicious';
          e.awareness = Math.min(1, e.awareness + .28 + strength * .35);
          e.lastKnown.set(playerPos.x + rand(-8, 8), playerPos.y, playerPos.z + rand(-8, 8));
          e.alertT = 9 + strength * 6;
        }
      }
    }
  }

  onExplosion(pos, radius = 20) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist2(e.group.position.x, e.group.position.z, pos.x, pos.z) < radius) {
        this.setAlert(e, pos);
      }
    }
  }

  damageArea(pos, radius, maxDamage) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z, e.group.position.y - pos.y);
      if (d < radius) {
        const dmg = maxDamage * (1 - d / radius);
        this.hitEnemy(e, dmg, 'body', e.group.position.clone().setY(e.group.position.y + 1.1), new THREE.Vector3(0, 1, 0));
      }
    }
  }

  update(dt, player, elapsed) {
    if (!player) return;
    this.player = player;
    this.aiAccum += dt;
    const tick = this.aiAccum >= .12;
    if (tick) this.aiAccum = 0;
    let maxAwareness = 0;
    let anyAlert = false;
    for (const e of this.enemies) {
      if (!e.alive) {
        this.updateDeath(e, dt);
        continue;
      }
      if (tick) this.updateAI(e, dt, player);
      this.updateAnim(e, dt, elapsed);
      maxAwareness = Math.max(maxAwareness, e.awareness);
      if (e.state === 'alert') anyAlert = true;
      if (e.targetMarker) {
        e.targetMarker.sprite.position.x = e.group.position.x;
        e.targetMarker.sprite.position.z = e.group.position.z;
        e.targetMarker.baseY = e.group.position.y + 2.55;
      }
    }
    this.detection = damp(this.detection, maxAwareness, 7, dt);
    this.alarm = anyAlert;
    if (this.alarm && this.alertTimer <= 0) { this.alertTimer = 1; this.onSpot?.(); }
    this.alertTimer = Math.max(0, this.alertTimer - dt);
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.line.material.opacity = Math.max(0, t.life / t.max) * .8;
        if (t.life <= 0) t.line.visible = false;
      }
    }
  }

  updateAI(e, dt, player) {
    const px = player.pos.x, pz = player.pos.z;
    const dx = px - e.group.position.x, dz = pz - e.group.position.z;
    const dist = Math.hypot(dx, dz);
    const eye = new THREE.Vector3(e.group.position.x, e.group.position.y + 1.62, e.group.position.z);
    const targetEye = new THREE.Vector3(px, player.pos.y + (player.crouched ? 1.25 : 1.65), pz);
    const night = this.world.timeKey === 'night';
    let viewDist = night ? 58 : this.world.weather === 'snow' ? 62 : 82;
    if (e.role === 'sniper') viewDist += 25;
    if (player.crouched) viewDist *= .8;
    let canSee = false;
    if (dist < viewDist) {
      const forward = new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
      const toPlayer = new THREE.Vector3(dx, 0, dz).normalize();
      const dot = forward.dot(toPlayer);
      if (dot > (e.state === 'alert' ? -.35 : .28)) {
        canSee = this.world.hasLineOfSight(eye, targetEye);
      }
    }
    if (canSee) {
      e.lastKnown.copy(player.pos);
      const close = 1 - clamp(dist / viewDist, 0, 1);
      const crouchFactor = player.crouched ? .55 : 1;
      const scopedFactor = player.scoped ? 1.25 : 1;
      const rate = (e.state === 'alert' ? .9 : .24) * (1 + close * 1.7) * crouchFactor * scopedFactor;
      e.awareness = Math.min(1.15, e.awareness + rate * dt);
      if (e.awareness > .32 && e.state === 'patrol') {
        e.state = 'suspicious'; e.alertT = 8;
      }
      if (e.awareness >= 1 && e.state !== 'alert') {
        this.setAlert(e, player.pos);
      }
    } else {
      e.awareness = Math.max(0, e.awareness - (e.state === 'alert' ? .035 : .09) * dt);
      if (e.state === 'suspicious') e.alertT -= dt;
      if (e.state === 'alert') e.alertT -= dt;
    }

    if (e.state === 'alert') {
      const visible = canSee;
      if (visible) {
        e.targetYaw = Math.atan2(-dx, -dz);
        e.fireT -= dt;
        if (dist < 135 && e.fireT <= 0) {
          this.enemyFire(e, player, dist, visible);
          e.fireT = e.role === 'sniper' ? rand(2.2, 3.8) : rand(1.2, 2.6);
        }
      } else if (dist > 8) {
        const tx = e.lastKnown.x, tz = e.lastKnown.z;
        const ddx = tx - e.group.position.x, ddz = tz - e.group.position.z;
        if (Math.hypot(ddx, ddz) > 3) {
          e.targetYaw = Math.atan2(-ddx, -ddz);
          this.moveEnemy(e, ddx, ddz, e.speed * 1.35, dt);
        }
      }
      if (e.alertT <= 0) { e.state = 'suspicious'; e.alertT = 7; e.awareness = .5; }
    } else if (e.state === 'suspicious') {
      if (e.lastKnown.lengthSq() > 0) {
        const ddx = e.lastKnown.x - e.group.position.x, ddz = e.lastKnown.z - e.group.position.z;
        e.targetYaw = Math.atan2(-ddx, -ddz);
        if (Math.hypot(ddx, ddz) > 4) this.moveEnemy(e, ddx, ddz, e.speed * .75, dt);
      }
      e.alertT -= dt;
      if (e.alertT <= 0) { e.state = 'patrol'; e.awareness *= .4; }
    } else {
      if (e.patrol && e.patrol.length > 1) {
        if (e.waitT > 0) {
          e.waitT -= dt;
          e.targetYaw = e.baseYaw + Math.sin(performance.now() * .0004 + e.walkPhase) * .5;
        } else {
          const wp = e.patrol[e.waypoint];
          const ddx = wp[0] - e.group.position.x, ddz = wp[1] - e.group.position.z;
          if (Math.hypot(ddx, ddz) < 1.2) {
            e.waypoint = (e.waypoint + 1) % e.patrol.length;
            e.waitT = rand(1.5, 4.2);
          } else {
            e.targetYaw = Math.atan2(-ddx, -ddz);
            this.moveEnemy(e, ddx, ddz, e.speed, dt, true);
          }
        }
      } else if (!e.stationary) {
        e.targetYaw += Math.sin(performance.now() * .0003 + e.walkPhase) * .005;
      }
    }

    // smooth turn
    let dy = e.targetYaw - e.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    e.yaw += dy * Math.min(1, dt * 6);
    e.group.rotation.y = e.yaw;
    if (e.tower) e.group.position.y = e.baseY;
    else if (!e.stationary) e.group.position.y = damp(e.group.position.y, this.world.heightAt(e.group.position.x, e.group.position.z), 10, dt);
  }

  moveEnemy(e, dx, dz, speed, dt, patrol = false) {
    const len = Math.hypot(dx, dz) || 1;
    const nx = e.group.position.x + (dx / len) * speed * dt;
    const nz = e.group.position.z + (dz / len) * speed * dt;
    if (!this.world.isBlocked(nx, nz, .38)) {
      e.group.position.x = nx; e.group.position.z = nz;
      e.walkPhase += dt * speed * 4.4;
    } else {
      // slide along axes
      if (!this.world.isBlocked(nx, e.group.position.z, .38)) e.group.position.x = nx;
      else if (!this.world.isBlocked(e.group.position.x, nz, .38)) e.group.position.z = nz;
      else if (patrol) { e.waypoint = (e.waypoint + 1) % e.patrol.length; e.waitT = 1; }
    }
    e.moving = true;
  }

  enemyFire(e, player, dist, visible) {
    const muzzle = new THREE.Vector3(e.group.position.x, e.group.position.y + 1.4, e.group.position.z);
    muzzle.addScaledVector(new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)), .7);
    const target = new THREE.Vector3(player.pos.x, player.pos.y + (player.crouched ? 1.15 : 1.55), player.pos.z);
    // aim error grows with distance and player movement
    const spread = clamp(dist / 110, 0, 1) * .65 + (player.moving ? .25 : 0) + (player.crouched ? .15 : .35);
    const errX = rand(-1, 1) * spread * .7, errY = rand(-1, 1) * spread * .45;
    const end = target.clone().add(new THREE.Vector3(errX, errY, errX * .7));
    const dir = end.clone().sub(muzzle).normalize();
    const hitChance = clamp(.68 - dist / 160 - (player.crouched ? .12 : 0) - (player.moving ? .12 : 0), .08, .7);
    const blocked = !this.world.hasLineOfSight(muzzle, target);
    const hit = !blocked && visible && Math.random() < hitChance;
    const actualEnd = hit ? target.clone() : end;
    this.tracer(muzzle, actualEnd);
    this.audio.enemyShot(dist);
    this.effects.muzzle(muzzle, dir);
    if (hit) {
      const dmg = e.role === 'sniper' ? rand(18, 30) : rand(7, 15);
      player.takeDamage(dmg, e);
      this.audio.whiz();
    } else if (Math.random() < .5) {
      this.audio.whiz();
    }
    // muzzle flash light subtle
  }

  tracer(from, to) {
    const t = this.tracers.find(x => x.life <= 0);
    if (!t) return;
    const arr = t.line.geometry.attributes.position.array;
    arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
    arr[3] = to.x; arr[4] = to.y; arr[5] = to.z;
    t.line.geometry.attributes.position.needsUpdate = true;
    t.line.visible = true; t.life = t.max = .12;
    t.line.material.opacity = .8;
  }

  updateAnim(e, dt, elapsed) {
    const moving = e.state === 'alert' && !e.moving ? false : e.moving;
    e.moving = false;
    if (e.state === 'alert' || e.state === 'suspicious') {
      e.aimT = damp(e.aimT, 1, 8, dt);
    } else {
      e.aimT = damp(e.aimT, 0, 5, dt);
    }
    const walk = e.state === 'patrol' || e.state === 'alert' ? Math.sin(e.walkPhase) : Math.sin(elapsed * 1.2 + e.walkPhase) * .1;
    e.legL.rotation.x = walk * .6;
    e.legR.rotation.x = -walk * .6;
    e.armL.rotation.x = damp(e.armL.rotation.x, -walk * .35 - e.aimT * 1.1, 8, dt);
    e.armR.rotation.x = damp(e.armR.rotation.x, walk * .35 - e.aimT * 1.15, 8, dt);
    e.rifleGroup.rotation.x = damp(e.rifleGroup.rotation.x, e.aimT * -.08, 6, dt);
    e.group.position.y = e.group.position.y;
    e.headGroup.rotation.y = Math.sin(elapsed * .8 + e.walkPhase) * .05;
    if (e.hitFlash > 0) {
      e.hitFlash -= dt;
    }
    if (!e.stationary && e.state === 'patrol') e.group.position.y = this.world.heightAt(e.group.position.x, e.group.position.z);
  }

  updateDeath(e, dt) {
    e.deathT += dt;
    const k = Math.min(1, e.deathT / .7);
    const ease = 1 - Math.pow(1 - k, 3);
    e.group.rotation.x = ease * (Math.PI / 2) * e.fallDir;
    if (e.tower) {
      e.group.position.y = e.baseY - ease * ease * 5.1;
      e.group.position.x += e.fallDir * dt * .3;
    } else {
      e.group.position.y = this.world.heightAt(e.group.position.x, e.group.position.z) + ease * .12;
    }
  }

  getTarget(name) {
    return this.enemies.find(e => e.target && e.id === name) || null;
  }

  countAlive(role = null) {
    return this.enemies.filter(e => e.alive && (!role || e.role === role)).length;
  }

  countKilledRole(role) {
    return this.enemies.filter(e => !e.alive && e.role === role).length;
  }

  cleanup() {
    for (const e of this.enemies) if (e.targetMarker) this.world.removeMarker(e.targetMarker);
    this.enemies = [];
  }
}
