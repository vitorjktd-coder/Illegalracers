import * as THREE from '../assets/three.module.min.js';
import { glowTexture, makeBlobShadowTexture, rand, clamp } from './utils.js';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.skidCount = 260;
    this.skidIndex = 0;
    this.skidGeo = new THREE.BoxGeometry(.27, .006, 1.35);
    this.skidMat = new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: .58, depthWrite: false });
    this.skids = new THREE.InstancedMesh(this.skidGeo, this.skidMat, this.skidCount);
    this.skids.frustumCulled = false;
    this.skids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.skidCount; i++) this.skids.setMatrixAt(i, this.zero);
    scene.add(this.skids);

    this.sparkCount = 140;
    this.sparkPos = new Float32Array(this.sparkCount * 3);
    this.sparkCol = new Float32Array(this.sparkCount * 3);
    for (let i = 0; i < this.sparkCount; i++) this.sparkPos[i * 3 + 1] = -100;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    this.sparkGeo = geo;
    this.sparks = new THREE.Points(geo, new THREE.PointsMaterial({
      size: .55, map: glowTexture(), vertexColors: true, transparent: true, opacity: .95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true
    }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
    this.particles = Array.from({ length: this.sparkCount }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0 }));
    this.sparkCursor = 0;
    this.nitro = null;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.pos = new THREE.Vector3();
    this.scale = new THREE.Vector3(1, 1, 1);
  }

  addSkid(x, z, yaw, width = 1) {
    this.e.set(0, yaw, 0);
    this.q.setFromEuler(this.e);
    this.pos.set(x, .028, z);
    this.scale.set(width, 1, 1);
    this.m4.compose(this.pos, this.q, this.scale);
    this.skids.setMatrixAt(this.skidIndex, this.m4);
    this.skids.instanceMatrix.needsUpdate = true;
    this.skidIndex = (this.skidIndex + 1) % this.skidCount;
  }

  spawnSparks(x, y, z, count = 14, color = [1, .42, .08], spread = 5) {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCount;
      const p = this.particles[idx];
      p.life = p.max = rand(.28, .72);
      p.vx = rand(-spread, spread);
      p.vy = rand(1, spread * .8);
      p.vz = rand(-spread, spread);
      this.sparkPos[idx * 3] = x + rand(-.2, .2);
      this.sparkPos[idx * 3 + 1] = y;
      this.sparkPos[idx * 3 + 2] = z + rand(-.2, .2);
      this.sparkCol[idx * 3] = color[0];
      this.sparkCol[idx * 3 + 1] = color[1];
      this.sparkCol[idx * 3 + 2] = color[2];
    }
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.color.needsUpdate = true;
  }

  attachNitroFlames(car) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f, transparent: true, opacity: .82, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x7fe9ff, transparent: true, opacity: .9, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const flames = [];
    const length = car.userData.length || 4.5;
    for (const x of [-.45, .45]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(.135, .82, 7), outerMat);
      outer.rotation.x = Math.PI / 2;
      outer.position.set(x, .3, length / 2 + .36);
      outer.visible = false;
      group.add(outer);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(.062, .48, 6), innerMat);
      inner.rotation.x = Math.PI / 2;
      inner.position.set(x, .3, length / 2 + .2);
      inner.visible = false;
      group.add(inner);
      flames.push({ outer, inner, x });
    }
    (car.userData.visual || car).add(group);
    this.nitro = { group, flames, outerMat, innerMat };
    return this.nitro;
  }

  updateNitro(active, intensity = 1) {
    if (!this.nitro) return;
    const pulse = .82 + Math.sin(performance.now() * .04) * .18;
    for (const f of this.nitro.flames) {
      f.outer.visible = active;
      f.inner.visible = active;
      if (active) {
        f.outer.scale.set(1 + pulse * .18, 1 + pulse * .2, (.8 + pulse * .45) * intensity);
        f.inner.scale.set(1, 1, (.7 + pulse * .5) * intensity);
      }
    }
    this.nitro.outerMat.opacity = active ? .62 : 0;
    this.nitro.innerMat.opacity = active ? .85 : 0;
  }

  reset() {
    for (let i = 0; i < this.skidCount; i++) this.skids.setMatrixAt(i, this.zero);
    this.skids.instanceMatrix.needsUpdate = true;
    this.skidIndex = 0;
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkPos[i * 3 + 1] = -100;
      this.particles[i].life = 0;
    }
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.updateNitro(false);
  }

  update(dt) {
    let changed = false;
    for (let i = 0; i < this.sparkCount; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      const idx = i * 3;
      if (p.life <= 0) {
        this.sparkPos[idx + 1] = -100;
      } else {
        p.vy -= 14 * dt;
        this.sparkPos[idx] += p.vx * dt;
        this.sparkPos[idx + 1] += p.vy * dt;
        this.sparkPos[idx + 2] += p.vz * dt;
        const f = clamp(p.life / p.max, 0, 1);
        this.sparkCol[idx] *= .98;
        this.sparkCol[idx + 1] = Math.max(0, this.sparkCol[idx + 1] * .975);
        this.sparkCol[idx + 2] = Math.max(0, this.sparkCol[idx + 2] * .96);
      }
      changed = true;
    }
    if (changed) {
      this.sparkGeo.attributes.position.needsUpdate = true;
      this.sparkGeo.attributes.color.needsUpdate = true;
    }
  }
}
