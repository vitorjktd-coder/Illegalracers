import * as THREE from '../assets/three.module.min.js';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const formatTime = t => {
  if (!Number.isFinite(t) || t < 0) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const c = Math.floor((t % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
export const ordinal = n => ['1ST', '2ND', '3RD', '4TH', '5TH'][n - 1] || `${n}TH`;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function makeCanvasTexture(w, h, draw, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.anisotropy = opts.anisotropy ?? 2;
  tex.needsUpdate = true;
  return tex;
}

let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  _glowTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.18, 'rgba(255,255,255,.88)');
    g.addColorStop(.45, 'rgba(255,255,255,.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  _glowTex.colorSpace = THREE.NoColorSpace;
  return _glowTex;
}

let _softTex = null;
export function softTexture() {
  if (_softTex) return _softTex;
  _softTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,.9)');
    g.addColorStop(.4, 'rgba(255,255,255,.38)');
    g.addColorStop(.8, 'rgba(255,255,255,.06)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  _softTex.colorSpace = THREE.NoColorSpace;
  return _softTex;
}

export function makeAsphaltTexture() {
  const rand = mulberry32(9137);
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#15171c'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const x = rand() * w, y = rand() * h;
      const v = 18 + rand() * 38;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},${.12 + rand() * .2})`;
      ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
    }
    for (let i = 0; i < 25; i++) {
      ctx.strokeStyle = `rgba(7,8,11,${.1 + rand() * .2})`;
      ctx.lineWidth = .5 + rand() * 2;
      ctx.beginPath();
      let x = rand() * w, y = rand() * h;
      ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += rand() * 20 - 10; y += rand() * 20 - 10; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(.5, 'rgba(255,255,255,.025)'); g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { repeat: [3, 240], anisotropy: 4 });
}

export function makeSidewalkTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#22242a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(7,8,10,.65)'; ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * .025})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }, { repeat: [2, 80], anisotropy: 2 });
}

export function makeCheckerTexture() {
  return makeCanvasTexture(256, 64, (ctx, w, h) => {
    const s = 32;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      ctx.fillStyle = ((x / s + y / s) & 1) ? '#e9f2ff' : '#0a0c11';
      ctx.fillRect(x, y, s, s);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,.05)'); g.addColorStop(.5, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { repeat: [9, 1], anisotropy: 4 });
}

export function makeBillboardTexture(lines, opts = {}) {
  const w = opts.w || 512, h = opts.h || 256;
  const bg = opts.bg || '#080b12';
  const accent = opts.accent || '#50e4ff';
  const hot = opts.hot || '#ff5a1f';
  const font = opts.font || 'Barlow Condensed, Arial Narrow, sans-serif';
  return makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(255,255,255,.03)');
    grad.addColorStop(.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,.04)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent; ctx.lineWidth = 7;
    ctx.shadowColor = accent; ctx.shadowBlur = 20;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.shadowBlur = 0;
    if (opts.bars) {
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? hot : accent;
        ctx.globalAlpha = .3;
        ctx.fillRect(30 + i * 12, h - 56, 5, 30);
      }
      ctx.globalAlpha = 1;
    }
    const main = lines[0] || 'VERDUGO';
    const sub = lines[1] || '';
    const small = lines[2] || '';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.floor(h * .34)}px ${font}`;
    ctx.fillStyle = opts.textColor || '#f2f8ff';
    ctx.shadowColor = accent; ctx.shadowBlur = 18;
    ctx.fillText(main, w / 2, h * (sub ? .4 : .5));
    ctx.shadowBlur = 0;
    if (sub) {
      ctx.font = `700 ${Math.floor(h * .17)}px ${font}`;
      ctx.fillStyle = hot;
      ctx.shadowColor = hot; ctx.shadowBlur = 14;
      ctx.fillText(sub, w / 2, h * .68);
      ctx.shadowBlur = 0;
    }
    if (small) {
      ctx.font = `600 ${Math.floor(h * .08)}px ${font}`;
      ctx.fillStyle = accent;
      ctx.globalAlpha = .75;
      ctx.fillText(small, w / 2, h * .85);
      ctx.globalAlpha = 1;
    }
  });
}

export function makeSignTexture(text, color = '#ff5a1f', bg = '#080a10') {
  return makeCanvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color; ctx.lineWidth = 9; ctx.shadowColor = color; ctx.shadowBlur = 22;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 92px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.fillStyle = '#f4f8ff';
    const chars = text.split('');
    const step = (h - 100) / Math.max(chars.length, 1);
    chars.forEach((c, i) => {
      ctx.shadowColor = color; ctx.shadowBlur = 18;
      ctx.fillStyle = i === chars.length - 1 ? color : '#f4f8ff';
      ctx.fillText(c, w / 2, 75 + step * (i + .5));
    });
    ctx.shadowBlur = 0;
  });
}

export function makeRoadSignTexture(lines, bg = '#0f5b38') {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e8f6ec'; ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2fff6';
    ctx.font = '700 54px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.fillText(lines[0] || '', 40, h * .3);
    ctx.font = '600 38px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.fillText(lines[1] || '', 40, h * .56);
    ctx.font = '700 34px "Barlow Condensed", Arial Narrow, sans-serif';
    ctx.fillText(lines[2] || '', 40, h * .8);
  });
}

export function colorize(geom, color, variance = 0) {
  const c = new THREE.Color(color);
  const count = geom.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const v = variance ? 1 + (Math.random() * 2 - 1) * variance : 1;
    arr[i * 3] = c.r * v; arr[i * 3 + 1] = c.g * v; arr[i * 3 + 2] = c.b * v;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geom;
}

export function boxAt(w, h, d, x, y, z, color) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return colorize(g, color);
}

export function mergeGeoms(geoms) {
  const valid = geoms.filter(Boolean).map(g => g.index ? g.toNonIndexed() : g);
  const attrNames = ['position', 'normal', 'uv', 'color'];
  const merged = new THREE.BufferGeometry();
  for (const name of attrNames) {
    if (!valid.every(g => g.attributes[name])) continue;
    const itemSize = valid[0].attributes[name].itemSize;
    let total = 0;
    for (const g of valid) total += g.attributes[name].count * itemSize;
    const arr = new Float32Array(total);
    let offset = 0;
    for (const g of valid) {
      arr.set(g.attributes[name].array, offset);
      offset += g.attributes[name].array.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  }
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

export function disposeObject(obj) {
  if (!obj) return;
  obj.traverse?.(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap']) if (m[key]) m[key].dispose?.();
        m.dispose?.();
      }
    }
  });
}

export function makePalmGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(.16, .28, 8, 5, 5);
  trunk.translate(0, 4, 0);
  colorize(trunk, 0x2a211a, .12);
  parts.push(trunk);
  const frondGeo = new THREE.ConeGeometry(.24, 3.3, 3, 1, false);
  frondGeo.rotateX(Math.PI / 2);
  frondGeo.translate(0, 0, 1.55);
  for (let i = 0; i < 7; i++) {
    const g = frondGeo.clone();
    g.rotateZ(-0.45 - Math.random() * .18);
    g.rotateY((i / 7) * Math.PI * 2 + Math.random() * .2);
    g.translate(0, 7.9, 0);
    colorize(g, i % 2 ? 0x13231c : 0x1a2e22, .1);
    parts.push(g);
  }
  return mergeGeoms(parts);
}

export function makeLampGeometry() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(.075, .12, 8.4, 5);
  pole.translate(0, 4.2, 0);
  colorize(pole, 0x242a31, .04);
  parts.push(pole);
  const arm = new THREE.BoxGeometry(2.2, .1, .1);
  arm.translate(1.0, 8.35, 0);
  colorize(arm, 0x242a31, .03);
  parts.push(arm);
  return mergeGeoms(parts);
}

export function makeWheelGeometry(radius = .38, width = .27) {
  const parts = [];
  const tire = new THREE.CylinderGeometry(radius, radius, width, 12);
  tire.rotateZ(Math.PI / 2);
  colorize(tire, 0x07080a);
  parts.push(tire);
  const rim = new THREE.CylinderGeometry(radius * .62, radius * .62, width + .02, 10);
  rim.rotateZ(Math.PI / 2);
  colorize(rim, 0x8d98a8, .1);
  parts.push(rim);
  const hub = new THREE.CylinderGeometry(radius * .2, radius * .2, width + .05, 8);
  hub.rotateZ(Math.PI / 2);
  colorize(hub, 0x1b1f26);
  parts.push(hub);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.BoxGeometry(width + .04, radius * .08, radius * .86);
    spoke.rotateX((i / 5) * Math.PI * 2);
    colorize(spoke, 0x777f8c, .08);
    parts.push(spoke);
  }
  return mergeGeoms(parts);
}

export function makeBlobShadowTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.9)');
    g.addColorStop(.5, 'rgba(0,0,0,.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

export function setShadow(mesh) {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function makeStars() {
  const positions = new Float32Array(500 * 3);
  const colors = new Float32Array(500 * 3);
  const c = new THREE.Color();
  for (let i = 0; i < 500; i++) {
    const r = 520 + Math.random() * 80;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * .82 + .04);
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r * .8 + 90;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    c.setHSL(.55 + Math.random() * .08, .4, .62 + Math.random() * .3);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
