import * as THREE from 'three';
import {
  clamp, lerp, smoothstep, dist2, mulberry32, fbm,
  noiseTexture, makeSpriteTexture, raySphere, rayAABB, disposeObject, rand
} from './utils.js';

const VILLAGE = { x: -52, z: 10 };
const BASE = { x: 56, z: -28 };
const BOUND = 148;

export class World {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'world';
    scene.add(this.root);
    this.colliders = [];
    this.occluders = [];
    this.destructibles = [];
    this.markers = [];
    this.extraction = null;
    this.fireLights = [];
    this.treeMeshes = [];
    this.grassMesh = null;
    this.rain = null;
    this.snow = null;
    this.weather = 'clear';
    this.timeKey = 'day';
    this.quality = 'high';
    this.config = null;
    this.lightningTimer = 12;
    this.lightningPulse = 0;
    this.onThunder = null;
    this.wind = new THREE.Vector3(0, 0, 0);
    this.textures = {
      ground: noiseTexture(256, [82, 91, 62], 34),
      wood: noiseTexture(128, [101, 76, 48], 26),
      rock: noiseTexture(128, [104, 100, 88], 35),
      sand: noiseTexture(128, [126, 113, 82], 22)
    };
    this.textures.ground.repeat.set(52, 52);
    this.textures.wood.repeat.set(3, 2);
    this.textures.rock.repeat.set(3, 3);
    this.cloudTex = makeSpriteTexture('cloud');
    this.markerTex = this.makeMarkerTexture();
    this.geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
      wheel: new THREE.CylinderGeometry(.55, .55, .35, 12)
    };
  }

  makeMarkerTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.translate(64, 64);
    ctx.strokeStyle = 'rgba(240,166,44,0.95)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(30, 0); ctx.lineTo(0, 34); ctx.lineTo(-30, 0); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = 'rgba(240,166,44,0.9)';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(240,166,44,0.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  heightAt(x, z) {
    let h = 1.6 * Math.sin(x * 0.026) + 1.2 * Math.cos(z * 0.031)
      + 0.65 * Math.sin((x + z) * 0.06) + 0.35 * Math.cos((x - z) * 0.09);
    h += 10.5 * smoothstep(76, 142, z);
    h += 5.5 * smoothstep(88, 146, -z);
    h += 4.2 * smoothstep(100, 146, Math.abs(x));
    const dv = dist2(x, z, VILLAGE.x, VILLAGE.z);
    h = lerp(0.65, h, smoothstep(20, 36, dv));
    const db = dist2(x, z, BASE.x, BASE.z);
    h = lerp(0.9, h, smoothstep(24, 41, db));
    return h;
  }

  normalAt(x, z) {
    const e = 0.6;
    const hL = this.heightAt(x - e, z), hR = this.heightAt(x + e, z);
    const hD = this.heightAt(x, z - e), hU = this.heightAt(x, z + e);
    return new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
  }

  clear() {
    disposeObject(this.root, false);
    this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.root.name = 'world';
    this.scene.add(this.root);
    this.colliders = []; this.occluders = []; this.destructibles = [];
    this.markers = []; this.extraction = null; this.fireLights = []; this.treeMeshes = [];
    this.grassMesh = null; this.rain = null; this.snow = null; this.sun = null; this.hemi = null;
    this.ambient = null; this.sky = null; this.clouds = []; this.stars = null;
    this.birds = []; this.buildings = [];
    this.windowMats = [];
    this.lampMats = [];
  }

  build(config) {
    this.clear();
    this.config = config;
    this.weather = config.weather || 'clear';
    this.timeKey = config.timeKey || 'day';
    const w = config.wind || { speed: 2, angle: 60 };
    const a = THREE.MathUtils.degToRad(w.angle);
    this.wind.set(Math.cos(a) * w.speed, 0, Math.sin(a) * w.speed);
    this.lightningTimer = 9 + Math.random() * 10;

    this.buildSky();
    this.buildLights();
    this.buildTerrain();
    this.buildMountains();
    this.buildVillage();
    this.buildBase();
    this.buildRoad();
    this.buildForest();
    this.buildGrass();
    this.buildRocks();
    this.buildWeather();
    this.buildAtmosphereProps();
    this.applyQuality(this.quality);
    return this;
  }

  buildSky() {
    const top = new THREE.Color();
    const bottom = new THREE.Color();
    const sunCol = new THREE.Color();
    if (this.timeKey === 'night') {
      top.set(0x050b16); bottom.set(0x1a2730); sunCol.set(0xbfd4e8);
    } else if (this.timeKey === 'dawn') {
      top.set(0x3b5069); bottom.set(0xd8b696); sunCol.set(0xffd9ab);
    } else {
      top.set(0x4e769c); bottom.set(0xc6cdbb); sunCol.set(0xffe9bf);
    }
    const geo = new THREE.SphereGeometry(700, 32, 18);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: top }, bottomColor: { value: bottom }, sunColor: { value: sunCol },
        sunDir: { value: new THREE.Vector3(.3, .5, -.6).normalize() }, offset: { value: 12 }, expo: { value: .7 }
      },
      vertexShader: `varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor; uniform vec3 sunColor; uniform vec3 sunDir; uniform float offset; uniform float expo; varying vec3 vWorld;
        void main(){ vec3 dir = normalize(vWorld); float h = max(pow(max(dir.y + offset*0.01,0.0), expo), 0.0); vec3 col = mix(bottomColor, topColor, h);
        float sun = pow(max(dot(dir, normalize(sunDir)),0.0), 900.0); float glow = pow(max(dot(dir, normalize(sunDir)),0.0), 8.0);
        col += sunColor * sun * 2.0 + sunColor * glow * 0.14; gl_FragColor = vec4(col,1.0); }`
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.root.add(this.sky);
    const sunY = this.timeKey === 'night' ? .55 : this.timeKey === 'dawn' ? .12 : .58;
    const sunX = this.timeKey === 'night' ? -.4 : -.55;
    this.sunDir = new THREE.Vector3(sunX, sunY, -.55).normalize();
    mat.uniforms.sunDir.value.copy(this.sunDir);

    if (this.timeKey === 'night') this.buildStars();
    this.buildClouds();
  }

  buildStars() {
    const count = 900;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(620);
      if (v.y < 40) v.y = Math.abs(v.y) + 40;
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xdce6f2, size: 1.5, sizeAttenuation: false, transparent: true, opacity: .8, fog: false });
    this.stars = new THREE.Points(geo, mat);
    this.root.add(this.stars);
  }

  buildClouds() {
    const night = this.timeKey === 'night';
    const count = this.weather === 'rain' || this.weather === 'snow' ? 14 : 9;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex, transparent: true, depthWrite: false, fog: false,
        color: this.weather === 'rain' ? 0x68716f : night ? 0x2d3940 : 0xf2efe4,
        opacity: this.weather === 'rain' ? .65 : .42
      });
      const s = new THREE.Sprite(mat);
      const ang = (i / count) * Math.PI * 2 + rand(-.3, .3);
      const r = rand(110, 340);
      s.position.set(Math.cos(ang) * r, rand(70, 120), Math.sin(ang) * r);
      s.scale.set(rand(70, 160), rand(16, 40), 1);
      s.userData.speed = rand(.4, 1.1);
      this.clouds.push(s); this.root.add(s);
    }
  }

  buildLights() {
    const night = this.timeKey === 'night';
    const dawn = this.timeKey === 'dawn';
    this.hemi = new THREE.HemisphereLight(night ? 0x334b66 : dawn ? 0xb9b4b0 : 0xaec9d6, night ? 0x1a2116 : dawn ? 0x5b584e : 0x5c6148, night ? .42 : dawn ? .8 : 1.05);
    this.root.add(this.hemi);
    this.ambient = new THREE.AmbientLight(night ? 0x223148 : 0xffffff, night ? .24 : .16);
    this.root.add(this.ambient);
    const sun = new THREE.DirectionalLight(night ? 0xa7c0dc : dawn ? 0xffce9d : 0xfff0cf, night ? .55 : dawn ? 1.8 : 2.55);
    sun.position.set(this.sunDir.x * 110, this.sunDir.y * 110, this.sunDir.z * 110);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.quality === 'low' ? 1024 : 2048, this.quality === 'low' ? 1024 : 2048);
    sun.shadow.camera.left = -75; sun.shadow.camera.right = 75;
    sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.035;
    this.sun = sun;
    this.root.add(sun); this.root.add(sun.target);
    const fill = new THREE.DirectionalLight(night ? 0x4a6f9d : 0xcfd6cb, night ? .18 : .22);
    fill.position.set(-40, 35, 60);
    this.root.add(fill);
    const fogColor = night ? 0x111a1f : dawn ? 0xbcae9e : this.weather === 'rain' ? 0x7b8580 : 0xb9c3b1;
    this.scene.fog = new THREE.FogExp2(fogColor, night ? .0062 : dawn ? .0046 : this.weather === 'rain' ? .0058 : .0022);
    this.scene.background = new THREE.Color(fogColor);
  }

  buildTerrain() {
    const size = 360, seg = 170;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color(0x70805a), cDry = new THREE.Color(0x968b64), cRock = new THREE.Color(0x827d70), cDark = new THREE.Color(0x53623f);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = this.heightAt(x, z);
      pos.setY(i, h);
      const n = fbm(x * 0.035 + 9, z * 0.035 - 4);
      const dry = smoothstep(.52, .8, fbm(x * .02 - 22, z * .02 + 8));
      c.copy(cGrass).lerp(cDry, dry * .55).lerp(cDark, smoothstep(.35, .75, n) * .4);
      c.lerp(cRock, smoothstep(12, 22, h) * .6);
      c.multiplyScalar(.88 + n * .24);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ map: this.textures.ground, vertexColors: true, roughness: .98, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.terrain = mesh;
  }

  buildMountains() {
    const cols = 180, rows = 16;
    const inner = 175, outer = 470;
    const pos = [], col = [], indices = [];
    const cBase = new THREE.Color(0x5c6a52);
    const cMid = new THREE.Color(0x74806c);
    const cRock = new THREE.Color(0x8f9287);
    const cSnow = new THREE.Color(0xd2d8d2);
    const tmp = new THREE.Color();
    const heights = [];
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1);
      const r = inner + (outer - inner) * t;
      heights.push([]);
      for (let j = 0; j < cols; j++) {
        const a = (j / cols) * Math.PI * 2;
        const cx = Math.cos(a), cz = Math.sin(a);
        const ridge = fbm(cx * 2.1 + 7, cz * 2.1 - 11);
        const ridge2 = fbm(cx * 6.3 - 2, cz * 6.3 + 4);
        const ridge3 = fbm(cx * 14 + 21, cz * 14 - 9);
        const peak = 26 + ridge * 74 + ridge2 * 30 + ridge3 * 12;
        let env;
        if (t < .34) env = smoothstep(0, .34, t);
        else env = 1 - smoothstep(.62, 1, t) * .6;
        const jag = .86 + Math.sin(a * 17 + ridge * 5) * .12 + Math.sin(a * 31 - 1.7) * .07;
        let y = peak * env * jag - 5;
        const rr = r + (fbm(cx * 4 + 31, cz * 4 - 17) - .5) * 34 * (t < .92 ? 1 : .18);
        const x = cx * rr, z = cz * rr;
        heights[i].push(y);
        pos.push(x, y, z);
        const snowLine = 62 + ridge2 * 16;
        const rockLine = 28 + ridge3 * 12;
        if (y > snowLine) tmp.copy(cRock).lerp(cSnow, smoothstep(snowLine, snowLine + 26, y));
        else if (y > rockLine) tmp.copy(cMid).lerp(cRock, smoothstep(rockLine, rockLine + 30, y));
        else tmp.copy(cBase).lerp(cMid, clamp(y / Math.max(1, rockLine), 0, 1));
        tmp.multiplyScalar(.92 + ridge3 * .26);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * cols + j;
        const b = i * cols + (j + 1) % cols;
        const c = (i + 1) * cols + j;
        const d = (i + 1) * cols + (j + 1) % cols;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    this.root.add(mesh);
    this.mountains = mesh;
  }

  addCollider(x, z, w, d, h, y = null) {
    const g = y === null ? this.heightAt(x, z) : y;
    const box = new THREE.Box3(
      new THREE.Vector3(x - w / 2, g - 1, z - d / 2),
      new THREE.Vector3(x + w / 2, g + h, z + d / 2)
    );
    const col = { box, x, z, w, d, h, g };
    this.colliders.push(col); this.occluders.push(col);
    return col;
  }

  addBuilding(opts) {
    const {
      x, z, w, d, h, rot = 0, style = 'village', wall = 0xb0a184, roof = 0x7b4b35,
      roofH = 3.2, windows = true, name = '', sign = ''
    } = opts;
    const g = this.heightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, g, z);
    group.rotation.y = rot;
    const wallMat = new THREE.MeshStandardMaterial({ color: wall, roughness: .92, map: style === 'village' ? this.textures.ground : null });
    if (style !== 'village') wallMat.map = null;
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wallMesh.position.y = h / 2;
    wallMesh.castShadow = true; wallMesh.receiveShadow = true;
    group.add(wallMesh);

    // foundation
    const found = new THREE.Mesh(new THREE.BoxGeometry(w + .35, .5, d + .35), new THREE.MeshStandardMaterial({ color: 0x6c685c, roughness: 1 }));
    found.position.y = .2; found.receiveShadow = true; group.add(found);

    // gable roof
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 - .55, 0); shape.lineTo(w / 2 + .55, 0); shape.lineTo(0, roofH); shape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: d + 1.1, bevelEnabled: false });
    roofGeo.translate(0, 0, -(d + 1.1) / 2);
    const roofMat = new THREE.MeshStandardMaterial({ color: roof, roughness: .88, flatShading: true });
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.position.y = h;
    roofMesh.castShadow = true; roofMesh.receiveShadow = true;
    group.add(roofMesh);

    if (style === 'village') {
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x4c3a27, roughness: .9 });
      for (const [bx, bz] of [[-w/2+.05, d/2+.03], [w/2-.05, d/2+.03], [-w/2+.05, -d/2-.03], [w/2-.05, -d/2-.03]]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(.20, h, .20), beamMat);
        beam.position.set(bx, h / 2, bz); group.add(beam);
      }
      for (const by of [h * .42, h * .78]) {
        const bh = new THREE.Mesh(new THREE.BoxGeometry(w + .08, .14, .14), beamMat);
        bh.position.set(0, by, d / 2 + .04); group.add(bh);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(.14, h * .38, .14), beamMat);
      cross.position.set(0, h * .6, d / 2 + .04); cross.rotation.z = .75; group.add(cross);
    }

    if (windows) {
      const winMat = new THREE.MeshStandardMaterial({ color: 0x1c2422, emissive: 0xffb65a, emissiveIntensity: 0, roughness: .35, metalness: .3 });
      this.windowMats.push(winMat);
      const countW = Math.max(2, Math.floor(w / 3.4));
      for (let i = 0; i < countW; i++) {
        const wx = -w / 2 + (i + .5) * (w / countW);
        for (const side of [1, -1]) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.15), winMat);
          win.position.set(wx, h * .58, side * (d / 2 + .04));
          if (side < 0) win.rotation.y = Math.PI;
          group.add(win);
          const frame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.36, .06), new THREE.MeshStandardMaterial({ color: 0x3c3327, roughness: .9 }));
          frame.position.set(wx, h * .58, side * (d / 2 + .02));
          if (side < 0) frame.rotation.y = Math.PI;
          group.add(frame);
        }
      }
      const doorMat = new THREE.MeshStandardMaterial({ color: 0x35291c, roughness: .85 });
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.1), doorMat);
      door.position.set(0, 1.05, d / 2 + .06);
      group.add(door);
    }
    if (sign) {
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#272a20'; ctx.fillRect(0, 0, 256, 64);
      ctx.strokeStyle = '#8b8a68'; ctx.strokeRect(3, 3, 250, 58);
      ctx.fillStyle = '#c5c09b'; ctx.font = 'bold 26px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(sign, 128, 34);
      const tex = new THREE.CanvasTexture(canvas);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .85), new THREE.MeshBasicMaterial({ map: tex }));
      board.position.set(0, h * .88, d / 2 + .07);
      group.add(board);
    }
    if (name) group.userData.name = name;
    this.root.add(group);

    // collider axis-aligned footprint
    const rw = Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * d;
    const rd = Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * d;
    this.addCollider(x, z, rw, rd, h + roofH, g);
    this.buildings = this.buildings || [];
    this.buildings.push({ group, x, z, w, d, h, g, rot });
    return group;
  }

  addSandbags(x, z, len, rot = 0) {
    const group = new THREE.Group();
    group.position.set(x, this.heightAt(x, z), z); group.rotation.y = rot;
    const mat = new THREE.MeshStandardMaterial({ color: 0x8b8361, roughness: 1 });
    const geo = new THREE.SphereGeometry(.34, 6, 4);
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const n = Math.max(2, Math.floor(len / .72) - r);
      for (let i = 0; i < n; i++) {
        const bag = new THREE.Mesh(geo, mat);
        bag.scale.set(1.2, .55, .7);
        bag.position.set((i - (n - 1) / 2) * .74, .28 + r * .30, 0);
        bag.castShadow = true; bag.receiveShadow = true;
        group.add(bag);
      }
    }
    this.root.add(group);
    return group;
  }

  addCrate(x, z, tag = '', size = 1.1) {
    const y = this.heightAt(x, z);
    const mat = new THREE.MeshStandardMaterial({ color: tag ? 0x7e7348 : 0x7a6541, map: this.textures.wood, roughness: .92 });
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rand(-.3, .3);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size * .82, size), mat);
    mesh.position.y = size * .41; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3d3323, roughness: .9 });
    for (const yy of [.2, .62]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(size + .04, .06, size + .04), trimMat);
      t.position.y = yy * size; g.add(t);
    }
    this.root.add(g);
    const d = { mesh: g, center: new THREE.Vector3(x, y + size * .4, z), radius: size * .62, hp: 2, maxHp: 2, type: 'crate', tag, alive: true, object: mesh };
    this.destructibles.push(d);
    return d;
  }

  addBarrel(x, z, tag = '', color = 0x6f4e2d) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: .62, metalness: .45, map: this.textures.rock });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, 1.05, 12), mat);
    b.position.y = .53; b.castShadow = true; b.receiveShadow = true; g.add(b);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x2d2b26, metalness: .7, roughness: .4 });
    for (const yy of [.22, .82]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.39, .035, 5, 14), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = yy; g.add(ring);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .05, 12), ringMat);
    cap.position.y = 1.07; g.add(cap);
    this.root.add(g);
    const d = { mesh: g, center: new THREE.Vector3(x, y + .55, z), radius: .55, hp: 2, maxHp: 2, type: 'barrel', tag, alive: true, explosive: true, object: b };
    this.destructibles.push(d);
    return d;
  }

  addFuelTank(x, z, tag = 'fuel') {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7a6f4a, roughness: .55, metalness: .35, map: this.textures.rock });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.4, 16), mat);
    tank.rotation.z = Math.PI / 2; tank.position.y = 1.6; tank.castShadow = true; tank.receiveShadow = true; g.add(tank);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x2f322b, roughness: .5, metalness: .6 });
    for (const bx of [-1.2, 0, 1.2]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.18, .06, 5, 20), bandMat);
      band.rotation.y = Math.PI / 2; band.position.set(bx, 1.6, 0); g.add(band);
    }
    for (const sx of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.2, .8, 1.6), bandMat);
      leg.position.set(sx, .4, 0); g.add(leg);
    }
    const hazard = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .7), new THREE.MeshBasicMaterial({ color: 0xd2b13d }));
    hazard.position.set(0, 1.9, 1.17); g.add(hazard);
    this.root.add(g);
    const d = { mesh: g, center: new THREE.Vector3(x, y + 1.55, z), radius: 1.75, hp: 3, maxHp: 3, type: 'fuel', tag, alive: true, explosive: true, radiusBig: 8.5, object: tank };
    this.destructibles.push(d);
    return d;
  }

  addRadio(x, z, tag = 'radio') {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x4b402b, roughness: .9 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.5, .12, .9), tableMat);
    table.position.y = .75; table.castShadow = true; g.add(table);
    for (const [lx, lz] of [[-.65, -.35], [.65, -.35], [-.65, .35], [.65, .35]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.1, .75, .1), tableMat);
      leg.position.set(lx, .37, lz); g.add(leg);
    }
    const radioMat = new THREE.MeshStandardMaterial({ color: 0x2e352b, roughness: .5, metalness: .4 });
    const radio = new THREE.Mesh(new THREE.BoxGeometry(.7, .38, .45), radioMat);
    radio.position.set(0, .98, 0); radio.castShadow = true; g.add(radio);
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(.24, .16), new THREE.MeshBasicMaterial({ color: 0x9fc8a6 }));
    dial.position.set(0, 1.0, .231); g.add(dial);
    const antMat = new THREE.MeshStandardMaterial({ color: 0x23271f, metalness: .6, roughness: .4 });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(.018, .025, 2.3, 5), antMat);
    ant.position.set(.42, 1.9, -.1); ant.rotation.z = -.1; g.add(ant);
    this.root.add(g);
    const d = { mesh: g, center: new THREE.Vector3(x, y + 1.0, z), radius: .9, hp: 2, maxHp: 2, type: 'radio', tag, alive: true, object: radio };
    this.destructibles.push(d);
    return d;
  }

  addWatchtower(x, z, h = 5) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x54432e, map: this.textures.wood, roughness: .92 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b3226, roughness: .9 });
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.24, h, .24), woodMat);
      leg.position.set(lx * .82, h / 2, lz * .82);
      leg.rotation.x = lz * .025; leg.rotation.z = -lx * .025;
      leg.castShadow = true; g.add(leg);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(.12, 3.2, .12), darkMat);
      brace.position.set(lx * .55, h * .38, lz * .55); brace.rotation.z = lx * .5; brace.rotation.x = -lz * .5; g.add(brace);
    }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(4.0, .22, 4.0), woodMat);
    floor.position.y = h; floor.castShadow = true; floor.receiveShadow = true; g.add(floor);
    for (const [lx, lz, rw] of [[0, 1.95, 4.0], [0, -1.95, 4.0], [1.95, 0, .1], [-1.95, 0, .1]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rw === .1 ? .1 : rw, .85, rw === .1 ? 3.9 : .1), darkMat);
      rail.position.set(lx, h + .55, lz); g.add(rail);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.0, 1.6, 4), new THREE.MeshStandardMaterial({ color: 0x3c4435, roughness: .8, flatShading: true }));
    roof.position.y = h + 3.2; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
    for (const [px, pz] of [[-1.65, -1.65], [1.65, -1.65], [-1.65, 1.65], [1.65, 1.65]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.12, 2.3, .12), woodMat);
      post.position.set(px, h + 1.2, pz); g.add(post);
    }
    this.root.add(g);
    this.addCollider(x, z, 4.0, 4.0, h + .3, y);
    return { group: g, top: y + h + .1, x, z };
  }

  addHangar(x, z, rot = 0) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    const wall = new THREE.MeshStandardMaterial({ color: 0x59604e, roughness: .86, metalness: .2 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(22, 7, 15), wall);
    body.position.y = 3.5; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x41483b, roughness: .7, metalness: .35 });
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.0, 22.5, 18, 1, false, 0, Math.PI), roofMat);
    roof.rotation.z = Math.PI / 2; roof.position.y = 7; roof.scale.y = .5; roof.castShadow = true; g.add(roof);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x252a23, roughness: .8, metalness: .4 });
    const door = new THREE.Mesh(new THREE.PlaneGeometry(10, 5.5), doorMat);
    door.position.set(0, 2.8, 7.51); g.add(door);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 5.5), new THREE.MeshBasicMaterial({ color: 0xc7a22b }));
    stripe.position.set(-2.5, 2.8, 7.52); stripe.rotation.z = .12; g.add(stripe);
    this.root.add(g);
    this.addCollider(x, z, Math.abs(Math.cos(rot)) * 22 + Math.abs(Math.sin(rot)) * 15, Math.abs(Math.sin(rot)) * 22 + Math.abs(Math.cos(rot)) * 15, 10, y);
    return g;
  }

  addTruck(x, z, rot = 0) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x5b6245, roughness: .8, metalness: .25 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, 2.2), bodyMat);
    cab.position.set(1.8, 1.55, 0); cab.castShadow = true; g.add(cab);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.1, 2.1), bodyMat);
    bed.position.set(-.9, 1.35, 0); g.add(bed);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.2, 2.2), new THREE.MeshStandardMaterial({ color: 0x4c5540, roughness: .95 }));
    cover.position.set(-.9, 2.4, 0); g.add(cover);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1b18, roughness: .9 });
    for (const [wx, wz] of [[1.8, 1.05], [1.8, -1.05], [-1.8, 1.05], [-1.8, -1.05]]) {
      const w = new THREE.Mesh(this.geo.wheel, wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(wx, .55, wz); g.add(w);
    }
    this.root.add(g);
    this.addCollider(x, z, Math.abs(Math.cos(rot)) * 5 + Math.abs(Math.sin(rot)) * 2.4, Math.abs(Math.sin(rot)) * 5 + Math.abs(Math.cos(rot)) * 2.4, 2.6, y);
    return g;
  }

  addTent(x, z, rot = 0, color = 0x5e624b) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide, flatShading: true });
    const shape = new THREE.Shape();
    shape.moveTo(-2.8, 0); shape.lineTo(2.8, 0); shape.lineTo(0, 2.5); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 4.6, bevelEnabled: false });
    geo.translate(0, 0, -2.3);
    const tent = new THREE.Mesh(geo, mat);
    tent.castShadow = true; g.add(tent);
    const opening = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.7), new THREE.MeshBasicMaterial({ color: 0x171a14 }));
    opening.position.set(0, .85, 2.32); g.add(opening);
    this.root.add(g);
    this.addCollider(x, z, 5.6, 4.6, 2.5, y);
    return g;
  }

  addBarracks(x, z, rot = 0, name = '') {
    const g = this.addBuilding({ x, z, w: 17, d: 7.5, h: 3.2, rot, style: 'military', wall: 0x656b50, roof: 0x3d4435, roofH: 1.6, sign: name });
    return g;
  }

  buildVillage() {
    const cx = VILLAGE.x, cz = VILLAGE.z;
    this.addBuilding({ x: cx - 16, z: cz - 14, w: 9, d: 7, h: 4.2, rot: 0, wall: 0xa99b7f, roof: 0x77412f, roofH: 3.0 });
    this.addBuilding({ x: cx + 3, z: cz - 17, w: 10, d: 6.5, h: 4.0, rot: Math.PI / 2, wall: 0x9b8f74, roof: 0x6d4231, roofH: 2.8 });
    this.addBuilding({ x: cx + 15, z: cz - 7, w: 8, d: 6, h: 3.6, rot: 0, wall: 0xb3a488, roof: 0x80533a, roofH: 2.6 });
    this.addBuilding({ x: cx - 13, z: cz + 12, w: 9.5, d: 7, h: 4.1, rot: Math.PI / 2, wall: 0xa2957a, roof: 0x6a3d2c, roofH: 3.0 });
    this.addBuilding({ x: cx + 8, z: cz + 16, w: 8.5, d: 6.4, h: 3.8, rot: 0, wall: 0xaca083, roof: 0x744735, roofH: 2.7 });
    this.addBuilding({ x: cx + 23, z: cz + 12, w: 13, d: 9, h: 5.2, rot: 0, style: 'village', wall: 0x8d8267, roof: 0x5d3b2b, roofH: 3.6, name: 'barn' });
    // church + bell tower
    this.addBuilding({ x: cx - 17, z: cz + 29, w: 10, d: 17, h: 6.0, rot: 0, wall: 0xb4ab91, roof: 0x584a3d, roofH: 4.2 });
    const tower = this.addBuilding({ x: cx - 17, z: cz + 39, w: 5.2, d: 5.2, h: 12.5, rot: 0, wall: 0xb8ae93, roof: 0x4a4a3d, roofH: 4.4, windows: false });
    const clock = new THREE.Mesh(new THREE.CircleGeometry(.9, 20), new THREE.MeshBasicMaterial({ color: 0x2c2b22 }));
    clock.position.set(cx - 17, this.heightAt(cx - 17, cz + 39) + 9, cz + 41.66); this.root.add(clock);

    // village well
    const wx = cx + 2, wz = cz + 2, wy = this.heightAt(wx, wz);
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x6d6758, map: this.textures.rock, roughness: 1 });
    const well = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 1.0, 12, 1, true), wellMat);
    well.position.set(wx, wy + .5, wz); well.castShadow = true; this.root.add(well);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.05, 14), new THREE.MeshStandardMaterial({ color: 0x1c2b2b, roughness: .1, metalness: .4 }));
    water.rotation.x = -Math.PI / 2; water.position.set(wx, wy + .25, wz); this.root.add(water);
    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.7, .7, 4), new THREE.MeshStandardMaterial({ color: 0x4c3a27, roughness: .9 }));
    wellRoof.position.set(wx, wy + 2.7, wz); wellRoof.rotation.y = Math.PI / 4; this.root.add(wellRoof);
    for (const [px, pz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.12, 2.4, .12), new THREE.MeshStandardMaterial({ color: 0x4c3a27 }));
      post.position.set(wx + px, wy + 1.2, wz + pz); this.root.add(post);
    }
    this.addCollider(wx, wz, 2.6, 2.6, 1.3, wy);

    // market stalls
    for (const [mx, mz] of [[cx - 6, cz + 2], [cx + 7, cz - 4]]) {
      const y = this.heightAt(mx, mz);
      const stall = new THREE.Group(); stall.position.set(mx, y, mz);
      const wood = new THREE.MeshStandardMaterial({ color: 0x5d4a31, roughness: .9 });
      for (const [px, pz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(.1, 2.2, .1), wood);
        p.position.set(px, 1.1, pz); stall.add(p);
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.0, .08, 3.0), new THREE.MeshStandardMaterial({ color: 0x8f835f, roughness: 1 }));
      canopy.position.y = 2.25; canopy.rotation.z = .04; stall.add(canopy);
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, .1, 1.1), wood);
      table.position.y = .9; stall.add(table);
      this.root.add(stall);
    }

    // radio objective
    this.addRadio(cx + 9, cz - 13, 'radio');
    // crates and barrels
    this.addCrate(cx + 13, cz - 2);
    this.addCrate(cx + 14.1, cz - 2.4);
    this.addCrate(cx - 20, cz + 21, '', .9);
    this.addBarrel(cx + 17, cz + 4);
    this.addBarrel(cx + 18.1, cz + 4.4);
    this.addBarrel(cx - 9, cz + 21);
    // sandbag positions
    this.addSandbags(cx - 24, cz + 4, 5.5, .1);
    this.addSandbags(cx + 20, cz - 11, 4.5, Math.PI / 2);
    this.addSandbags(cx + 2, cz - 22, 6, 0);
    // fences
    this.buildFenceLine(cx - 30, cz - 20, 18, 0);
    this.buildFenceLine(cx + 26, cz + 24, 15, Math.PI / 2);
    // campfire
    this.addCampfire(cx - 2, cz + 7);
    // hay
    for (const [hx, hz] of [[cx + 20, cz - 15], [cx - 23, cz + 17], [cx + 27, cz + 16]]) {
      const y = this.heightAt(hx, hz);
      const hay = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.15, 1.4, 9), new THREE.MeshStandardMaterial({ color: 0xa39354, roughness: 1 }));
      hay.position.set(hx, y + .7, hz); hay.castShadow = true; this.root.add(hay);
    }
    // graves
    for (let i = 0; i < 10; i++) {
      const gx = cx - 34 - (i % 3) * 1.5, gz = cz + 34 + Math.floor(i / 3) * 2.2;
      const y = this.heightAt(gx, gz);
      const grave = new THREE.Mesh(new THREE.BoxGeometry(.45, .8, .12), new THREE.MeshStandardMaterial({ color: 0x5e5d53, roughness: 1 }));
      grave.position.set(gx, y + .4, gz); grave.rotation.z = rand(-.1, .1); this.root.add(grave);
    }
  }

  buildFenceLine(x, z, len, rot = 0) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    const mat = new THREE.MeshStandardMaterial({ color: 0x514330, roughness: 1 });
    for (let i = 0; i < len; i += 1.8) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.25, .12), mat);
      p.position.set(i - len / 2, .62, 0); g.add(p);
    }
    for (const yy of [.38, .82]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, .08, .07), mat);
      rail.position.set(0, yy, 0); g.add(rail);
    }
    this.root.add(g);
  }

  addCampfire(x, z) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x65645a, roughness: 1 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(.22, 0), stoneMat);
      stone.position.set(Math.cos(a) * .7, .13, Math.sin(a) * .7); g.add(stone);
    }
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3a2b1c, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, 1.2, 6), logMat);
      log.rotation.z = Math.PI / 2; log.rotation.y = i * Math.PI / 2 + .4; log.position.y = .2; g.add(log);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(.32, .9, 7), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: .9 }));
    flame.position.y = .68; g.add(flame);
    const light = new THREE.PointLight(0xff8e3e, this.timeKey === 'night' ? 7 : 3, 14, 2);
    light.position.set(0, 1.0, 0); g.add(light);
    this.fireLights.push({ light, flame, base: this.timeKey === 'night' ? 7 : 3 });
    this.root.add(g);
  }

  buildBase() {
    const cx = BASE.x, cz = BASE.z;
    this.addBarracks(cx - 18, cz - 14, Math.PI / 2, 'BARRACKS 1');
    this.addBarracks(cx + 14, cz - 14, Math.PI / 2, 'BARRACKS 3');
    this.addBuilding({ x: cx - 2, z: cz + 9, w: 18, d: 11, h: 4.4, rot: 0, style: 'military', wall: 0x6b7058, roof: 0x3f4637, roofH: 1.8, sign: 'HQ // COMMAND' });
    this.addHangar(cx + 24, cz + 2, 0);
    this.addBuilding({ x: cx - 5, z: cz + 26, w: 8, d: 6, h: 3.2, rot: 0, style: 'military', wall: 0x666a52, roof: 0x394034, roofH: 1.2, windows: false });
    this.addWatchtower(cx - 27, cz - 23, 5.2);
    this.addWatchtower(cx + 23, cz - 23, 5.2);
    this.fuel = [];
    this.fuel.push(this.addFuelTank(cx - 15, cz + 17, 'fuel'));
    this.fuel.push(this.addFuelTank(cx - 10.2, cz + 17, 'fuel'));
    this.fuel.push(this.addFuelTank(cx - 5.4, cz + 17, 'fuel'));
    // containers
    for (const [dx, dz, rot, tall] of [[-25, 10, 0, 1], [-25, 18, 0, 2], [28, -13, Math.PI / 2, 1], [33, -8, Math.PI / 2, 1]]) {
      const x = cx + dx, z = cz + dz, y = this.heightAt(x, z);
      const stack = tall === 2 ? 2 : 1;
      for (let s = 0; s < stack; s++) {
        const mat = new THREE.MeshStandardMaterial({ color: s ? 0x56624a : 0x7a5b3b, roughness: .7, metalness: .4, map: this.textures.rock });
        const cont = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.6, 2.5), mat);
        cont.position.set(x, y + 1.35 + s * 2.65, z); cont.rotation.y = rot;
        cont.castShadow = true; cont.receiveShadow = true; this.root.add(cont);
      }
      const rw = Math.abs(Math.cos(rot)) * 6 + Math.abs(Math.sin(rot)) * 2.5;
      const rd = Math.abs(Math.sin(rot)) * 6 + Math.abs(Math.cos(rot)) * 2.5;
      this.addCollider(x, z, rw, rd, 2.7 * stack, y);
    }
    // trucks + tents
    this.addTruck(cx + 8, cz - 22, .2);
    this.addTruck(cx - 19, cz + 22, Math.PI / 2 + .1);
    this.addTent(cx - 26, cz + 2, .2, 0x59604a);
    this.addTent(cx - 27, cz - 6, -.1, 0x64684f);
    this.addTent(cx + 17, cz + 13, Math.PI / 2, 0x555c48);
    // sandbag bunkers
    this.addSandbags(cx + 5, cz - 27, 7, 0);
    this.addSandbags(cx - 12, cz - 28, 6, 0);
    this.addSandbags(cx + 31, cz + 14, 5, Math.PI / 2);
    // barrels, crates
    for (const [bx, bz] of [[cx + 18, cz + 23], [cx + 19.2, cz + 23.5], [cx - 23, cz - 6], [cx - 22, cz - 7.2], [cx + 4, cz + 21]]) this.addBarrel(bx, bz);
    this.addCrate(cx + 20, cz + 21, '', 1.2);
    this.addCrate(cx + 21.3, cz + 21.2, '', 1.0);
    this.addCrate(cx - 13, cz + 23, '', 1.1);
    this.addCrate(cx - 24, cz + 14, '', 1.0);
    // radar dish
    const rx = cx + 30, rz = cz - 16, ry = this.heightAt(rx, rz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .16, 5.5, 8), new THREE.MeshStandardMaterial({ color: 0x454b3c, metalness: .6, roughness: .5 }));
    pole.position.set(rx, ry + 2.75, rz); this.root.add(pole);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(2.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), new THREE.MeshStandardMaterial({ color: 0x8b8f7c, metalness: .5, roughness: .4, side: THREE.DoubleSide }));
    dish.position.set(rx, ry + 5.2, rz); dish.rotation.x = -1.0; dish.rotation.y = .8; this.root.add(dish);
    // gate
    this.addCheckpoint(cx - 4, cz - 36);
    // floodlights
    for (const [lx, lz] of [[cx - 18, cz - 30], [cx + 20, cz - 30], [cx + 2, cz + 18]]) {
      const y = this.heightAt(lx, lz);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(.1, .14, 6, 6), new THREE.MeshStandardMaterial({ color: 0x3c4137 }));
      p.position.set(lx, y + 3, lz); this.root.add(p);
      const head = new THREE.Mesh(new THREE.BoxGeometry(.7, .4, .4), new THREE.MeshStandardMaterial({ color: 0x35382f }));
      head.position.set(lx, y + 6.0, lz); this.root.add(head);
      const bulbMat = new THREE.MeshBasicMaterial({ color: this.timeKey === 'night' ? 0xffe6a7 : 0x66695c });
      const bulb = new THREE.Mesh(new THREE.PlaneGeometry(.5, .3), bulbMat);
      bulb.position.set(lx, y + 5.9, lz + .21); this.root.add(bulb);
      if (this.timeKey === 'night') {
        const pl = new THREE.PointLight(0xffdf9d, 15, 24, 2);
        pl.position.set(lx, y + 5.8, lz + .4); this.root.add(pl);
        this.lampMats.push(bulbMat);
      }
    }
    // antenna mast
    const ax = cx - 30, az = cz + 18, ay = this.heightAt(ax, az);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.07, .1, 10, 6), new THREE.MeshStandardMaterial({ color: 0x474a3d, metalness: .6, roughness: .4 }));
    mast.position.set(ax, ay + 5, az); this.root.add(mast);
    for (const yy of [4, 7, 9]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, .05, .05), new THREE.MeshStandardMaterial({ color: 0x3c3f35 }));
      bar.position.set(ax, ay + yy, az); this.root.add(bar);
    }
    // flag
    const fx = cx + 2, fz = cz + 4, fy = this.heightAt(fx, fz);
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, 7, 6), new THREE.MeshStandardMaterial({ color: 0x4a4a40 }));
    flagPole.position.set(fx, fy + 3.5, fz); this.root.add(flagPole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.3, 8, 1), new THREE.MeshStandardMaterial({ color: 0x8f3528, side: THREE.DoubleSide, roughness: .9 }));
    flag.position.set(fx + 1.2, fy + 6, fz); this.root.add(flag);
  }

  addCheckpoint(x, z) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4b503e, roughness: .9, metalness: .2 });
    for (const dx of [-4, 4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.2, 2.6, .2), mat);
      post.position.set(dx, 1.3, 0); g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(8.4, .18, .18), new THREE.MeshStandardMaterial({ color: 0xb44435, roughness: .8 }));
    bar.position.y = 2.5; g.add(bar);
    const signMat = new THREE.MeshBasicMaterial({ color: 0xc4bfa1 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .6), signMat);
    sign.position.set(0, 2.0, .11); g.add(sign);
    this.root.add(g);
  }

  buildRoad() {
    const pts = [
      [-125, 92], [-92, 68], [-67, 45], [-52, 18], [-25, 6], [8, 10], [36, 4], [56, -4], [64, -22], [72, -50], [92, -75], [120, -98]
    ];
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1])));
    const N = 180, halfW = 3.0;
    const verts = [], uvs = [], indices = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const nx = -tan.z, nz = tan.x;
      const l = Math.hypot(nx, nz) || 1;
      const left = new THREE.Vector3(p.x + nx / l * halfW, 0, p.z + nz / l * halfW);
      const right = new THREE.Vector3(p.x - nx / l * halfW, 0, p.z - nz / l * halfW);
      left.y = this.heightAt(left.x, left.z) + .045;
      right.y = this.heightAt(right.x, right.z) + .045;
      verts.push(left.x, left.y, left.z, right.x, right.y, right.z);
      uvs.push(0, t * 20, 1, t * 20);
      if (i < N) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices); geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x786c54, map: this.textures.sand, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    const road = new THREE.Mesh(geo, mat);
    road.receiveShadow = true;
    this.root.add(road);
  }

  buildForest() {
    const rng = mulberry32(3391);
    const count = this.quality === 'low' ? 240 : this.quality === 'medium' ? 360 : 480;
    const trunkGeo = new THREE.CylinderGeometry(.16, .3, 3.2, 5);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b543d, roughness: 1, map: this.textures.wood });
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    trunk.castShadow = this.quality === 'high'; trunk.receiveShadow = true;
    const pineGeo = new THREE.ConeGeometry(1.55, 4.6, 6);
    pineGeo.translate(0, 3.2, 0);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const pine = new THREE.InstancedMesh(pineGeo, pineMat, count);
    pine.castShadow = this.quality === 'high';
    const leafGeo = new THREE.IcosahedronGeometry(2.0, 0);
    leafGeo.translate(0, 4.2, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const leaf = new THREE.InstancedMesh(leafGeo, leafMat, count);
    leaf.castShadow = this.quality === 'high';
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
    const pineList = [], leafList = [];
    let tries = 0;
    while (pineList.length + leafList.length < count && tries < count * 40) {
      tries++;
      const x = (rng() * 2 - 1) * 150, z = (rng() * 2 - 1) * 150;
      if (dist2(x, z, VILLAGE.x, VILLAGE.z) < 43) continue;
      if (dist2(x, z, BASE.x, BASE.z) < 43) continue;
      if (dist2(x, z, 6, 108) < 22) continue;
      if (dist2(x, z, -108, -66) < 12 || dist2(x, z, 108, 38) < 12 || dist2(x, z, 108, 72) < 12) continue;
      // road corridor
      if (Math.abs(z - (x * .1 + 6)) < 9 && x > -90 && x < 110) continue;
      const dens = fbm(x * .025 + 44, z * .025 - 31);
      const inForest = z < -35 || x < -80 || (x > 95 && z < 30) || dens > .58;
      if (!inForest && rng() > .16) continue;
      const scale = .8 + rng() * 1.25;
      const y = this.heightAt(x, z);
      const isPine = (z < -20 || rng() > .45) && rng() > .22;
      if (isPine) pineList.push({ x, y, z, scale, rot: rng() * Math.PI * 2 });
      else leafList.push({ x, y, z, scale, rot: rng() * Math.PI * 2 });
    }
    const setInst = (mesh, list, applyColor) => {
      list.forEach((t, i) => {
        p.set(t.x, t.y - .05, t.z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
        s.set(t.scale * (applyColor === 'leaf' ? 1.1 : 1), t.scale, t.scale * (applyColor === 'leaf' ? 1.1 : 1));
        m.compose(p, q, s); mesh.setMatrixAt(i, m);
        if (applyColor === 'leaf' && mesh.setColorAt) {
          const c = new THREE.Color().setHSL(.25 + rng() * .07, .26 + rng() * .16, .26 + rng() * .12);
          mesh.setColorAt(i, c);
        }
        if (applyColor === 'pine' && mesh.setColorAt) {
          const c = new THREE.Color().setHSL(.28 + rng() * .05, .26 + rng() * .14, .2 + rng() * .12);
          mesh.setColorAt(i, c);
        }
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    setInst(pine, pineList, 'pine');
    setInst(leaf, leafList, 'leaf');
    setInst(trunk, [...pineList, ...leafList], null);
    // trunk matrix alignment doesn't matter much, but use list positions separately
    // recreate trunk list correctly (heights are same for both)
    const all = [...pineList, ...leafList];
    all.forEach((t, i) => {
      p.set(t.x, t.y - .05, t.z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot); s.set(t.scale, t.scale, t.scale);
      m.compose(p, q, s); trunk.setMatrixAt(i, m);
    });
    trunk.count = all.length; trunk.instanceMatrix.needsUpdate = true; trunk.computeBoundingSphere();
    this.root.add(trunk, pine, leaf);
    this.treeMeshes = [trunk, pine, leaf];
  }

  buildGrass() {
    const count = this.quality === 'low' ? 500 : this.quality === 'medium' ? 1000 : 1600;
    const geo = new THREE.BufferGeometry();
    const verts = [], uvs = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const dx = Math.cos(a) * .28, dz = Math.sin(a) * .28;
      verts.push(-dx, 0, -dz, dx, 0, dz, dx, .55, dz, -dx, 0, -dz, dx, .55, dz, -dx, .55, -dz);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 64, 64);
      ctx.strokeStyle = 'rgba(210,220,180,.9)'; ctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) { const x = 6 + Math.random() * 52; ctx.beginPath(); ctx.moveTo(x, 64); ctx.quadraticCurveTo(x + (Math.random() - .5) * 20, 30, x + (Math.random() - .5) * 24, Math.random() * 18); ctx.stroke(); }
      const t = new THREE.CanvasTexture(c); return t;
    })();
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .25, transparent: true, side: THREE.DoubleSide, color: 0x6f7c57, roughness: 1, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const rng = mulberry32(8081);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let i = 0;
    while (i < count) {
      const x = (rng() * 2 - 1) * 115, z = (rng() * 2 - 1) * 125;
      if (dist2(x, z, VILLAGE.x, VILLAGE.z) < 18 || dist2(x, z, BASE.x, BASE.z) < 22) continue;
      const y = this.heightAt(x, z);
      const sc = .65 + rng() * 1.2;
      p.set(x, y + .02, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28); s.set(sc, sc * (.7 + rng() * .7), sc);
      m.compose(p, q, s); mesh.setMatrixAt(i, m); i++;
    }
    mesh.count = i; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    mesh.renderOrder = 1;
    this.grassMesh = mesh;
    this.root.add(mesh);
  }

  buildRocks() {
    const rng = mulberry32(9902);
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8c897a, roughness: 1, flatShading: true, map: this.textures.rock });
    const mesh = new THREE.InstancedMesh(geo, mat, 90);
    mesh.castShadow = this.quality === 'high'; mesh.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let i = 0;
    while (i < 90) {
      const x = (rng() * 2 - 1) * 145, z = (rng() * 2 - 1) * 145;
      if (dist2(x, z, VILLAGE.x, VILLAGE.z) < 24 || dist2(x, z, BASE.x, BASE.z) < 26) continue;
      const y = this.heightAt(x, z);
      const sc = .4 + rng() * 1.9;
      p.set(x, y + sc * .3, z); q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 6, rng() * 3)); s.set(sc, sc * (rng() * .7 + .4), sc * (rng() * .6 + .6));
      m.compose(p, q, s); mesh.setMatrixAt(i, m); i++;
    }
    mesh.count = i; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    this.root.add(mesh);
  }

  buildWeather() {
    if (this.weather !== 'rain' && this.weather !== 'snow') return;
    const count = this.weather === 'rain' ? 1700 : 1200;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    this.weatherSpeed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(-38, 38); pos[i * 3 + 1] = rand(0, 35); pos[i * 3 + 2] = rand(-38, 38);
      this.weatherSpeed[i] = this.weather === 'rain' ? rand(18, 27) : rand(1.4, 3.0);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    let mat;
    if (this.weather === 'rain') {
      const c = document.createElement('canvas'); c.width = 8; c.height = 64; const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(200,220,230,0)'); g.addColorStop(.5, 'rgba(200,220,230,.8)'); g.addColorStop(1, 'rgba(200,220,230,0)');
      ctx.fillStyle = g; ctx.fillRect(3, 0, 2, 64);
      const tex = new THREE.CanvasTexture(c);
      mat = new THREE.PointsMaterial({ size: .55, map: tex, transparent: true, depthWrite: false, opacity: .55, color: 0xb9ccd6, blending: THREE.AdditiveBlending });
    } else {
      const c = document.createElement('canvas'); c.width = c.height = 32; const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 15); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
      mat = new THREE.PointsMaterial({ size: .32, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: .85, color: 0xf2f5f3 });
    }
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.root.add(points);
    if (this.weather === 'rain') this.rain = points; else this.snow = points;
  }

  buildAtmosphereProps() {
    // distant birds / dust specks are faked with a few slow sprites for atmosphere
    if (this.timeKey !== 'night') {
      for (let i = 0; i < 5; i++) {
        const mat = new THREE.SpriteMaterial({ color: 0x3d443c, transparent: true, opacity: .65, depthWrite: false });
        const s = new THREE.Sprite(mat);
        s.scale.set(.9, .18, 1);
        s.position.set(rand(-80, 80), rand(18, 34), rand(-80, 80));
        s.userData.base = s.position.clone(); s.userData.phase = rand(0, 6.28); s.userData.speed = rand(.6, 1.4);
        this.root.add(s); (this.birds = this.birds || []).push(s);
      }
    }
  }

  applyQuality(q) {
    this.quality = q;
    const high = q === 'high', low = q === 'low';
    if (this.grassMesh) this.grassMesh.visible = !low;
    for (const m of this.treeMeshes) m.castShadow = high;
    if (this.sun) { this.sun.castShadow = q !== 'low'; this.sun.shadow.mapSize.set(low ? 1024 : high ? 2048 : 1536, low ? 1024 : high ? 2048 : 1536); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    if (this.rain) this.rain.visible = !low;
    if (this.snow) this.snow.visible = !low;
  }

  addMarker(position, color = 0xf0a62c, scale = 1.2) {
    const mat = new THREE.SpriteMaterial({ map: this.markerTex, transparent: true, depthWrite: false, color, opacity: .9 });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(position);
    sprite.scale.set(scale, scale, 1);
    this.root.add(sprite);
    const m = { sprite, baseY: position.y, phase: rand(0, 6.28), scale };
    this.markers.push(m);
    return m;
  }

  removeMarker(m) {
    if (!m) return;
    this.root.remove(m.sprite); m.sprite.material.dispose();
    this.markers = this.markers.filter(x => x !== m);
  }

  addExtraction(pos, radius = 10) {
    const y = this.heightAt(pos.x, pos.z);
    const group = new THREE.Group(); group.position.set(pos.x, y, pos.z);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x9fc27a, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * .78, radius, 40), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = .06; group.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(radius * .35, radius * .4, 32), ringMat);
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = .06; group.add(ring2);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb54a, transparent: true, opacity: .12, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 30, 12, 1, true), beamMat);
    beam.position.y = 15; group.add(beam);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.markerTex, color: 0xffbe5c, transparent: true, opacity: .8, depthWrite: false }));
    glow.position.y = 2.6; glow.scale.set(2.2, 2.2, 1); group.add(glow);
    this.root.add(group);
    this.extraction = { group, ring, ring2, glow, beam, pos, radius };
    return this.extraction;
  }

  flashExtraction(active) {
    if (!this.extraction) return;
    this.extraction.group.visible = active;
  }

  // ── Ballistics / collision ────────────────────────────
  raycastWorld(p0, p1, includeTerrain = true) {
    const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
    const len = Math.hypot(dx, dy, dz);
    let best = null;
    if (includeTerrain) {
      const steps = Math.max(2, Math.min(500, Math.ceil(len / 1.6)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = p0.x + dx * t, y = p0.y + dy * t, z = p0.z + dz * t;
        const h = this.heightAt(x, z);
        if (y <= h) {
          // refine
          const tPrev = (i - 1) / steps;
          let lo = tPrev, hi = t;
          for (let k = 0; k < 5; k++) {
            const mid = (lo + hi) / 2;
            const mx = p0.x + dx * mid, my = p0.y + dy * mid, mz = p0.z + dz * mid;
            if (my <= this.heightAt(mx, mz)) hi = mid; else lo = mid;
          }
          const tt = hi;
          const point = new THREE.Vector3(p0.x + dx * tt, p0.y + dy * tt, p0.z + dz * tt);
          best = { t: tt, point, normal: this.normalAt(point.x, point.z), type: 'terrain', dist: len * tt };
          break;
        }
      }
    }
    for (const c of this.colliders) {
      const hit = rayAABB(p0, p1, c.box);
      if (hit && (!best || hit.t < best.t)) {
        best = { t: hit.t, point: p0.clone().addScaledVector(new THREE.Vector3(dx, dy, dz), hit.t), normal: hit.normal, type: 'structure', collider: c, dist: len * hit.t };
      }
    }
    for (const d of this.destructibles) {
      if (!d.alive) continue;
      const t = raySphere(p0, p1, d.center, d.radius);
      if (t !== null && (!best || t < best.t)) {
        best = { t, point: p0.clone().addScaledVector(new THREE.Vector3(dx, dy, dz), t), normal: new THREE.Vector3(dx, dy, dz).normalize().multiplyScalar(-1), type: d.type, destructible: d, dist: len * t };
      }
    }
    return best;
  }

  hasLineOfSight(a, b) {
    const v = new THREE.Vector3().subVectors(b, a);
    const dist = v.length();
    const hit = this.raycastWorld(a, b);
    return !hit || hit.dist > dist - .45;
  }

  isBlocked(x, z, radius = .42) {
    if (Math.abs(x) > BOUND - 2 || Math.abs(z) > BOUND - 2) return true;
    for (const c of this.colliders) {
      if (x > c.box.min.x - radius && x < c.box.max.x + radius && z > c.box.min.z - radius && z < c.box.max.z + radius) {
        if (c.box.max.y > this.heightAt(x, z) + 0.3) return true;
      }
    }
    return false;
  }

  damageDestructible(d, amount, source = null) {
    if (!d || !d.alive) return false;
    d.hp -= amount;
    if (d.hp > 0) return false;
    d.alive = false;
    this.root.remove(d.mesh);
    d.mesh.traverse(o => { if (o.geometry) o.geometry.dispose?.(); });
    // explosion effects are handled by game for audio and damage
    return true;
  }

  update(dt, playerPos = null, time = 0) {
    // shadows follow the player
    if (this.sun && playerPos) {
      this.sun.target.position.set(playerPos.x, playerPos.y, playerPos.z);
      this.sun.position.set(playerPos.x + this.sunDir.x * 110, playerPos.y + this.sunDir.y * 110, playerPos.z + this.sunDir.z * 110);
      this.sun.target.updateMatrixWorld();
    }
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt * 1.8;
      if (c.position.x > 380) c.position.x = -380;
    }
    for (const f of this.fireLights) {
      const flick = .82 + Math.sin(time * 9 + f.light.position.x) * .1 + Math.random() * .08;
      f.light.intensity = f.base * flick;
      f.flame.scale.y = .9 + Math.sin(time * 11 + f.light.position.z) * .12;
      f.flame.rotation.y += dt * 2;
    }
    for (const m of this.markers) {
      const bob = Math.sin(time * 2.4 + m.phase) * .18;
      m.sprite.position.y = m.baseY + bob;
      m.sprite.material.opacity = .65 + Math.sin(time * 2.4 + m.phase) * .2;
    }
    if (this.extraction) {
      const pulse = 1 + Math.sin(time * 2.4) * .06;
      this.extraction.ring.scale.setScalar(pulse);
      this.extraction.glow.material.opacity = .55 + Math.sin(time * 3.2) * .25;
      this.extraction.beam.rotation.y += dt * .25;
    }
    for (const b of (this.birds || [])) {
      b.position.x = b.userData.base.x + Math.sin(time * b.userData.speed + b.userData.phase) * 22;
      b.position.z = b.userData.base.z + Math.cos(time * b.userData.speed * .7 + b.userData.phase) * 14;
      b.position.y = b.userData.base.y + Math.sin(time * .8 + b.userData.phase) * 2;
    }
    // rain / snow follow camera
    if (playerPos) {
      for (const pts of [this.rain, this.snow]) {
        if (!pts) continue;
        const pos = pts.geometry.attributes.position;
        const speed = this.weatherSpeed;
        const isSnow = pts === this.snow;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - speed[i] * dt;
          let x = pos.getX(i) + (isSnow ? Math.sin(time * .7 + i) * dt * .7 : 0) + this.wind.x * dt * .12;
          let z = pos.getZ(i) + (isSnow ? Math.cos(time * .5 + i) * dt * .5 : 0) + this.wind.z * dt * .12;
          if (y < -2) { y = 34 + Math.random() * 6; x = rand(-38, 38); z = rand(-38, 38); }
          if (x > 38) x -= 76; if (x < -38) x += 76;
          if (z > 38) z -= 76; if (z < -38) z += 76;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        pts.position.set(playerPos.x, playerPos.y - 6, playerPos.z);
      }
    }
    if (this.weather === 'rain') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 12 + Math.random() * 18;
        this.lightningPulse = .22;
        this.onThunder?.(Math.random() * 600);
      }
      if (this.lightningPulse > 0) {
        this.lightningPulse -= dt;
        if (this.sun) this.sun.intensity = (this.timeKey === 'night' ? .55 : 2.0) + (this.lightningPulse > 0 ? 3.5 * (this.lightningPulse / .22) : 0);
      } else if (this.sun) this.sun.intensity = this.timeKey === 'night' ? .55 : this.timeKey === 'dawn' ? 1.8 : 2.55;
    }
    if (this.timeKey === 'night') {
      for (const wm of this.windowMats) wm.emissiveIntensity = .55 + Math.sin(time * 1.7 + wm.id) * .06;
    }
  }

  getScenicCamera(t) {
    const angle = t * 0.035;
    const r = 120;
    const x = Math.cos(angle + 1.1) * r, z = Math.sin(angle + 1.1) * r + 10;
    const y = Math.max(this.heightAt(x, z), 0) + 27 + Math.sin(t * .1) * 3;
    return { pos: new THREE.Vector3(x, y, z), look: new THREE.Vector3(VILLAGE.x, 8, VILLAGE.z) };
  }
}

export { VILLAGE, BASE };
