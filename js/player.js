import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, rand } from './utils.js';
import { getWeapon, getScope, getSkin } from './config.js';

const EYE_STAND = 1.68;
const EYE_CROUCH = 1.12;

export class Player {
  constructor(camera, world, effects, audio) {
    this.camera = camera;
    this.world = world;
    this.effects = effects;
    this.audio = audio;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.baseYaw = 0; this.basePitch = 0;
    this.bobTime = 0;
    this.stepAcc = 0;
    this.health = 100;
    this.breath = 100;
    this.crouched = false;
    this.crouchT = 0;
    this.sprinting = false;
    this.aiming = false;
    this.scoped = false;
    this.holdBreath = false;
    this.breathLocked = false;
    this.reloading = false;
    this.bolting = false;
    this.reloadT = 0;
    this.boltT = 0;
    this.cooldown = 0;
    this.recoil = 0;
    this.recoilYaw = 0;
    this.shake = 0;
    this.swayTime = 0;
    this.scopeSwayPhase = rand(0, 100);
    this.zoomIndex = 0;
    this.alive = false;
    this.weapon = getWeapon('m24');
    this.scope = getScope('x4');
    this.skin = getSkin('woodland');
    this.ammo = this.weapon.magSize;
    this.reserve = this.weapon.reserveMax;
    this.shotsFired = 0;
    this.moving = false;
    this.wasScoped = false;
    this.deathTime = 0;
    this.stamina = 100;
    this.buildViewModel();
  }

  buildViewModel() {
    const root = new THREE.Group();
    root.name = 'viewmodel';
    this.camera.add(root);
    this.vmRoot = root;
    this.vmGroup = new THREE.Group();
    root.add(this.vmGroup);

    const skin = this.skin;
    this.mats = {
      body: new THREE.MeshStandardMaterial({ color: skin.color, roughness: .55, metalness: .25, emissive: skin.color, emissiveIntensity: .18 }),
      metal: new THREE.MeshStandardMaterial({ color: skin.metal, roughness: .38, metalness: .8, emissive: 0x1c1d1a, emissiveIntensity: .5 }),
      accent: new THREE.MeshStandardMaterial({ color: skin.accent, roughness: .6, metalness: .3, emissive: skin.accent, emissiveIntensity: .15 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1d2d2a, roughness: .1, metalness: .6, emissive: 0x0a1a18 }),
      black: new THREE.MeshStandardMaterial({ color: 0x121412, roughness: .5, metalness: .5 }),
      glove: new THREE.MeshStandardMaterial({ color: 0x403c30, roughness: .95, emissive: 0x15150f, emissiveIntensity: .5 })
    };
    const add = (geo, mat, pos, rot = [0, 0, 0], parent = this.vmGroup) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos); m.rotation.set(...rot);
      parent.add(m); return m;
    };
    // receiver / stock / barrel
    add(new THREE.BoxGeometry(.075, .09, .58), this.mats.body, [0, 0, 0]);
    add(new THREE.BoxGeometry(.082, .11, .20), this.mats.body, [0, -.01, .27]);
    add(new THREE.BoxGeometry(.07, .085, .25), this.mats.body, [0, -.025, .43]);
    add(new THREE.BoxGeometry(.062, .055, .20), this.mats.body, [0, -.048, .59], [.06, 0, 0]);
    add(new THREE.BoxGeometry(.055, .065, .14), this.mats.body, [0, -.06, .69], [.12, 0, 0]);
    // barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.014, .018, .62, 8), this.mats.metal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .018, -.62); this.vmGroup.add(barrel);
    add(new THREE.CylinderGeometry(.028, .022, .11, 10), this.mats.metal, [0, .018, -.95], [Math.PI / 2, 0, 0]);
    add(new THREE.BoxGeometry(.048, .03, .13), this.mats.metal, [0, .02, -.83]);
    // trigger guard
    add(new THREE.TorusGeometry(.035, .006, 5, 10, Math.PI), this.mats.metal, [0, -.085, .13], [0, Math.PI / 2, Math.PI]);
    // magazine
    this.magMesh = add(new THREE.BoxGeometry(.045, .11, .13), this.mats.metal, [0, -.095, .08], [-.16, 0, 0]);
    // bolt handle
    this.boltMesh = new THREE.Group(); this.boltMesh.position.set(.055, .006, .19); this.vmGroup.add(this.boltMesh);
    const boltArm = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .13, 6), this.mats.metal);
    boltArm.rotation.z = Math.PI / 2; boltArm.position.x = .045; this.boltMesh.add(boltArm);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(.026, 8, 6), this.mats.metal);
    boltKnob.position.x = .11; this.boltMesh.add(boltKnob);
    // scope rail & scope
    add(new THREE.BoxGeometry(.04, .025, .28), this.mats.metal, [0, .062, .01]);
    const scopeMat = this.mats.black;
    const scopeTube = add(new THREE.CylinderGeometry(.042, .042, .26, 12), scopeMat, [0, .105, .01], [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(.052, .042, .06, 12), scopeMat, [0, .105, .15], [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(.048, .055, .07, 12), scopeMat, [0, .105, -.145], [Math.PI / 2, 0, 0]);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.039, 12), this.mats.glass);
    lens.position.set(0, .105, .182); this.vmGroup.add(lens);
    // scope turret
    add(new THREE.CylinderGeometry(.022, .022, .035, 8), this.mats.metal, [0, .15, .02], [0, 0, 0]);
    add(new THREE.CylinderGeometry(.019, .019, .03, 8), this.mats.metal, [.04, .105, .02], [0, 0, Math.PI / 2]);
    // bipod
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.007, .008, .20, 5), this.mats.metal);
      leg.position.set(.02 * s, -.055, -.70); leg.rotation.z = .45 * s; leg.rotation.x = -.28; this.vmGroup.add(leg);
    }
    // hands/gloves
    add(new THREE.BoxGeometry(.065, .085, .12), this.mats.glove, [.015, -.09, .16], [.2, 0, 0]);
    add(new THREE.BoxGeometry(.06, .075, .09), this.mats.glove, [-.015, -.075, -.16], [-.1, 0, 0]);
    add(new THREE.BoxGeometry(.065, .07, .2), this.mats.glove, [-.04, -.13, .28], [.3, 0, -.1]);
    // muzzle anchor
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, .018, -1.01);
    this.vmGroup.add(this.muzzle);

    this.vmGroup.position.set(.29, -.27, -.48);
    this.vmGroup.rotation.set(0, .035, 0);
    this.vmGroup.scale.setScalar(.9);
    const vmLight = new THREE.PointLight(0xffeccb, 1.5, 2.6, 2);
    vmLight.position.set(.25, .1, .15);
    this.camera.add(vmLight);
    this.vmLight = vmLight;
    this.vmBase = this.vmGroup.position.clone();
    this.vmRotBase = this.vmGroup.rotation.clone();
    this.camera.add(this.vmRoot);
    this.rebuildViewModelSkin();
  }

  rebuildViewModelSkin() {
    const s = this.skin;
    this.mats.body.color.setHex(s.color);
    this.mats.body.emissive.setHex(s.color);
    this.mats.metal.color.setHex(s.metal);
    this.mats.accent.color.setHex(s.accent);
    this.mats.accent.emissive.setHex(s.accent);
  }

  spawn(config, loadout) {
    this.weapon = getWeapon(loadout.weapon);
    this.scope = getScope(loadout.scope);
    this.skin = getSkin(loadout.skin);
    this.rebuildViewModelSkin();
    this.ammo = this.weapon.magSize;
    this.reserve = this.weapon.reserveMax;
    this.health = 100; this.breath = 100; this.stamina = 100;
    this.crouched = false; this.crouchT = 0;
    this.reloading = false; this.bolting = false; this.cooldown = 0;
    this.recoil = 0; this.recoilYaw = 0; this.shake = 0; this.deathTime = 0;
    this.aiming = false; this.scoped = false; this.holdBreath = false;
    this.zoomIndex = 0;
    this.alive = true;
    this.shotsFired = 0;
    this.pos.set(config.x, 0, config.z);
    this.pos.y = this.world.heightAt(config.x, config.z);
    this.yaw = config.yaw || 0; this.pitch = config.pitch || 0;
    this.baseYaw = this.yaw; this.basePitch = this.pitch;
    this.vel.set(0, 0, 0);
    this.bobTime = 0; this.stepAcc = 0;
    this.vmRoot.visible = true;
    this.updateCamera(0, true);
  }

  get zoomMag() {
    const list = this.zoomOptions;
    return list[clamp(this.zoomIndex, 0, list.length - 1)];
  }

  get zoomOptions() {
    const base = this.scope.mag;
    if (base <= 4) return [3, 4, 5, 6];
    if (base <= 6) return [4, 6, 8];
    if (base <= 8) return [6, 8, 10];
    return [8, 12, 16];
  }

  zoomIn() { this.zoomIndex = Math.min(this.zoomOptions.length - 1, this.zoomIndex + 1); return this.zoomMag; }
  zoomOut() { this.zoomIndex = Math.max(0, this.zoomIndex - 1); return this.zoomMag; }

  setLoadout(weapon, scope, skin) {
    this.weapon = getWeapon(weapon);
    this.scope = getScope(scope);
    this.skin = getSkin(skin);
    this.rebuildViewModelSkin();
    this.ammo = Math.min(this.ammo, this.weapon.magSize);
    this.reserve = this.weapon.reserveMax;
    this.zoomIndex = 0;
  }

  toggleCrouch() {
    if (!this.alive) return;
    this.crouched = !this.crouched;
    if (this.crouched) this.sprinting = false;
    this.audio?.footstep(true, false);
  }

  setScoped(on) {
    if (!this.alive) return;
    this.scoped = on;
    if (on) this.aiming = true;
    if (!on) this.zoomIndex = this.zoomIndex;
  }

  setAiming(on) {
    if (!this.alive) return;
    this.aiming = on;
  }

  startReload() {
    if (!this.alive || this.reloading || this.bolting || this.ammo >= this.weapon.magSize || this.reserve <= 0) return false;
    this.reloading = true;
    this.reloadT = this.weapon.reloadTime;
    this.scoped = false;
    this.audio?.reload();
    return true;
  }

  tryFire(now) {
    if (!this.alive || this.reloading || this.bolting || this.cooldown > 0) return null;
    if (this.ammo <= 0) {
      this.audio?.dryFire();
      if (this.reserve > 0) this.startReload();
      return null;
    }
    this.ammo--;
    this.shotsFired++;
    this.recoil = this.weapon.recoil;
    this.recoilYaw = rand(-1, 1) * this.weapon.recoil * .32;
    this.shake = Math.min(1, .2 + this.weapon.recoil * .16);
    this.cooldown = this.weapon.fireMode === 'SEMI' ? .34 : .18;
    this.bolting = this.weapon.fireMode === 'BOLT';
    this.boltT = this.weapon.boltTime;
    this.effects.muzzle(this.getMuzzleWorld(), this.getForwardFlat());
    this.audio.shot(this.weapon.id);
    return this.weapon;
  }

  getMuzzleWorld() {
    const v = new THREE.Vector3();
    this.muzzle.getWorldPosition(v);
    return v;
  }

  getEyePosition() {
    return this.camera.position.clone();
  }

  getForwardFlat() {
    const v = new THREE.Vector3(0, 0, -1);
    v.applyQuaternion(this.camera.quaternion);
    return v;
  }

  takeDamage(amount, from = null) {
    if (!this.alive) return false;
    this.health = clamp(this.health - amount, 0, 100);
    this.shake = Math.min(1.4, this.shake + amount * .035);
    if (this.health <= 0) {
      this.alive = false;
      this.deathTime = 0;
      return true;
    }
    return false;
  }

  heal(amount) { this.health = clamp(this.health + amount, 0, 100); }
  addAmmo(frac = 1) { this.reserve = Math.min(this.weapon.reserveMax, this.reserve + Math.ceil(this.weapon.reserveMax * frac)); }

  update(dt, input, elapsed) {
    if (!this.alive) {
      this.deathTime += dt;
      this.camera.position.y = damp(this.camera.position.y, this.world.heightAt(this.pos.x, this.pos.z) + .45, 4, dt);
      this.camera.rotation.z = damp(this.camera.rotation.z, .9, 2, dt);
      return;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.swayTime += dt;
    this.scopeSwayPhase += dt;

    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const need = this.weapon.magSize - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take; this.reserve -= take;
        this.reloading = false;
      }
    }
    if (this.bolting) {
      this.boltT -= dt;
      if (this.boltT <= 0) { this.bolting = false; this.audio?.bolt(); }
    }

    // movement input
    const mx = input.x || 0, my = input.y || 0;
    this.moving = Math.abs(mx) + Math.abs(my) > .08;
    this.sprinting = !!input.sprint && my > .2 && !this.crouched && !this.aiming && !this.reloading;
    let speed = this.sprinting ? 5.6 : this.crouched ? 1.5 : 3.15;
    if (this.aiming) speed = Math.min(speed, 1.65);
    if (this.scoped) speed = Math.min(speed, 1.2);
    this.stamina = clamp(this.stamina + (this.sprinting ? -16 : 14) * dt, 0, 100);
    if (this.stamina <= 0) this.sprinting = false;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3().addScaledVector(forward, my).addScaledVector(right, mx);
    if (wish.lengthSq() > 1) wish.normalize();
    const targetVel = wish.multiplyScalar(speed);
    this.vel.x = damp(this.vel.x, targetVel.x, 9, dt);
    this.vel.z = damp(this.vel.z, targetVel.z, 9, dt);
    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    const radius = .42;
    let fx = this.pos.x, fz = this.pos.z;
    if (!this.world.isBlocked(nx, this.pos.z, radius)) fx = nx; else this.vel.x *= .1;
    if (!this.world.isBlocked(fx, nz, radius)) fz = nz; else this.vel.z *= .1;
    this.pos.x = clamp(fx, -146, 146);
    this.pos.z = clamp(fz, -146, 146);
    this.pos.y = damp(this.pos.y, this.world.heightAt(this.pos.x, this.pos.z), 14, dt);

    // stance
    this.crouchT = damp(this.crouchT, this.crouched ? 1 : 0, 9, dt);
    const eye = lerp(EYE_STAND, EYE_CROUCH, this.crouchT);

    // footsteps
    if (this.moving) {
      this.stepAcc += (this.sprinting ? 7.2 : this.crouched ? 2.1 : 4.4) * dt;
      if (this.stepAcc > 1) {
        this.stepAcc = 0;
        this.audio?.footstep(this.crouched, this.world.weather === 'rain');
      }
      this.bobTime += dt * (this.sprinting ? 12 : this.crouched ? 5 : 8);
    } else {
      this.bobTime += dt * 2;
    }

    // breath
    const wantHold = !!input.holdBreath && this.breath > 1 && (this.aiming || this.scoped);
    this.holdBreath = wantHold;
    if (wantHold) this.breath = clamp(this.breath - 22 * dt, 0, 100);
    else this.breath = clamp(this.breath + 16 * dt, 0, 100);
    if (this.breath <= .5) this.breathLocked = true;
    if (this.breath > 25) this.breathLocked = false;

    // camera sway
    const scopedAmt = this.scoped ? 1 : this.aiming ? .45 : .2;
    const holdFactor = this.holdBreath ? .12 : 1;
    const breathFactor = this.breath > 15 ? 1 : 1.6;
    const moveFactor = 1 + Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 4) * .6;
    const swayAmp = .0026 * scopedAmt * holdFactor * breathFactor * moveFactor;
    const swayYaw = Math.sin(this.swayTime * .72 + this.scopeSwayPhase) * swayAmp + Math.sin(this.swayTime * 1.61) * swayAmp * .42;
    const swayPitch = Math.cos(this.swayTime * .57 + this.scopeSwayPhase) * swayAmp * .8 + Math.sin(this.swayTime * 1.27) * swayAmp * .35;
    const bobAmt = this.moving ? (this.sprinting ? .05 : .028) : 0;
    const bobY = Math.sin(this.bobTime * 2) * bobAmt * (this.aiming ? .25 : 1);
    const bobX = Math.cos(this.bobTime) * bobAmt * .6 * (this.aiming ? .25 : 1);

    this.recoil = damp(this.recoil, 0, 6.5, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 8, dt);
    this.shake = damp(this.shake, 0, 4.5, dt);
    const shakeX = (Math.random() - .5) * this.shake * .018;
    const shakeY = (Math.random() - .5) * this.shake * .018;
    this.pitch = clamp(this.pitch, -1.35, 1.2);

    this.camera.position.set(
      this.pos.x + bobX + shakeX * .5,
      this.pos.y + eye + bobY,
      this.pos.z + shakeY * .5
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + swayYaw + this.recoilYaw * .008;
    this.camera.rotation.x = this.pitch + swayPitch - this.recoil * .018;
    this.camera.rotation.z = Math.sin(this.bobTime) * .0025 * (this.moving ? 1 : .2) + (this.aiming ? 0 : Math.sin(this.swayTime * .4) * .002);

    // weapon fov & visibility
    let fovBase = 68;
    if (this.scoped) fovBase = 68 / this.zoomMag;
    else if (this.aiming) fovBase = 46;
    this.camera.fov = damp(this.camera.fov, fovBase, this.scoped ? 14 : 10, dt);
    this.camera.updateProjectionMatrix();
    this.vmRoot.visible = this.alive && !this.scoped && this.camera.fov > 25;

    // viewmodel animation
    const ads = this.aiming && !this.scoped ? 1 : 0;
    const targetPos = new THREE.Vector3(
      lerp(.29, .045, ads),
      lerp(-.27, -.175, ads) - (this.reloading ? .16 : 0) + Math.sin(this.bobTime * 2) * (this.moving ? .006 : .0015),
      lerp(-.48, -.40, ads) + this.recoil * .012 + (this.reloading ? .04 : 0)
    );
    const swayX = Math.sin(this.swayTime * .9) * .004 * (1 + (this.moving ? 1.5 : 0));
    const swayY = Math.cos(this.swayTime * .7) * .004;
    this.vmGroup.position.x = damp(this.vmGroup.position.x, targetPos.x + swayX, 11, dt);
    this.vmGroup.position.y = damp(this.vmGroup.position.y, targetPos.y + swayY, 11, dt);
    this.vmGroup.position.z = damp(this.vmGroup.position.z, targetPos.z, 13, dt);
    let rotX = -.018 + this.recoil * .026 + (this.reloading ? .7 : 0) + (this.bolting ? Math.sin((1 - this.boltT / this.weapon.boltTime) * Math.PI) * .07 : 0);
    let rotZ = this.reloading ? .38 : 0;
    this.vmGroup.rotation.x = damp(this.vmGroup.rotation.x, rotX, 12, dt);
    this.vmGroup.rotation.y = damp(this.vmGroup.rotation.y, this.reloading ? -.35 : .035, 12, dt);
    this.vmGroup.rotation.z = damp(this.vmGroup.rotation.z, rotZ, 10, dt);

    // bolt handle animation
    if (this.bolting) {
      const p = 1 - this.boltT / this.weapon.boltTime;
      const k = Math.sin(clamp(p, 0, 1) * Math.PI);
      this.boltMesh.rotation.z = -k * 1.25;
      this.boltMesh.position.z = .19 + k * .12;
    } else {
      this.boltMesh.rotation.z = damp(this.boltMesh.rotation.z, 0, 8, dt);
      this.boltMesh.position.z = damp(this.boltMesh.position.z, .19, 8, dt);
    }
    // magazine animation
    if (this.reloading) {
      const p = 1 - this.reloadT / this.weapon.reloadTime;
      const out = smoothstep(0, .3, p) * (1 - smoothstep(.55, .9, p));
      this.magMesh.position.y = -.095 - out * .28;
      this.magMesh.rotation.x = -.16 + out * .8;
    } else {
      this.magMesh.position.y = damp(this.magMesh.position.y, -.095, 8, dt);
      this.magMesh.rotation.x = damp(this.magMesh.rotation.x, -.16, 8, dt);
    }
  }

  updateCamera(dt, snap = false) {
    const eye = lerp(EYE_STAND, EYE_CROUCH, this.crouchT);
    this.camera.position.set(this.pos.x, this.pos.y + eye, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    if (snap) {
      let fov = this.scoped ? 68 / this.zoomMag : this.aiming ? 46 : 68;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  look(dx, dy, sensitivity, scopeSensitivity) {
    if (!this.alive) return;
    const sens = (this.scoped ? scopeSensitivity : sensitivity) * .0022;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    this.pitch = clamp(this.pitch, -1.35, 1.2);
  }

  dispose() {
    this.camera.remove(this.vmRoot);
  }
}
