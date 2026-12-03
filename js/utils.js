import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const pad = (n, w = 2) => String(n).padStart(w, '0');
export function formatTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${pad(m)}:${pad(s)}`;
}
export function signedAngle(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
export function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, z) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += amp * valueNoise(x * f, z * f); f *= 2.03; amp *= 0.5; }
  return s;
}

export function raySphere(p0, p1, center, radius) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const fx = p0.x - center.x, fy = p0.y - center.y, fz = p0.z - center.z;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

// slab test; returns {t, normal} or null
export function rayAABB(p0, p1, box) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  let tmin = 0, tmax = 1;
  let nAxis = -1, nSign = 1;
  const axes = [['x', box.min.x, box.max.x], ['y', box.min.y, box.max.y], ['z', box.min.z, box.max.z]];
  for (const [axis, lo, hi] of axes) {
    const p = p0[axis], d = axis === 'x' ? dx : axis === 'y' ? dy : dz;
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return null;
      continue;
    }
    let t1 = (lo - p) / d, t2 = (hi - p) / d;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = axis; nSign = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (nAxis === -1) return null;
  const normal = new THREE.Vector3(0, 0, 0);
  normal[nAxis] = nSign;
  // determine entry side more accurately for the dominant axis
  if (tmin <= 0) return null;
  return { t: tmin, normal };
}

export function makeCanvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function noiseTexture(size = 256, base = [58, 68, 45], variance = 28) {
  return makeCanvasTexture(size, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let i = 0; i < s * s; i++) {
      const n = fbm((i % s) * 0.08, Math.floor(i / s) * 0.08) * 0.7 + Math.random() * 0.3;
      img.data[i * 4] = clamp(base[0] + (n - .5) * variance, 0, 255);
      img.data[i * 4 + 1] = clamp(base[1] + (n - .5) * variance, 0, 255);
      img.data[i * 4 + 2] = clamp(base[2] + (n - .5) * variance, 0, 255);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}

export function setColorBrightness(color, f) {
  const c = new THREE.Color(color);
  c.multiplyScalar(f);
  return c;
}

export function disposeObject(obj, disposeTextures = true) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose?.();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (disposeTextures) m.map?.dispose?.(); m.dispose?.(); }
    }
  });
}

export function makeSpriteTexture(kind = 'smoke') {
  const s = 128;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  if (kind === 'smoke') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(230,225,210,0.75)');
    g.addColorStop(0.45, 'rgba(190,185,170,0.32)');
    g.addColorStop(1, 'rgba(160,155,140,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  } else if (kind === 'glow') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.12, 'rgba(255,220,140,0.9)');
    g.addColorStop(0.4, 'rgba(255,150,40,0.35)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  } else if (kind === 'blood') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(120,18,12,0.95)');
    g.addColorStop(0.5, 'rgba(90,12,8,0.5)');
    g.addColorStop(1, 'rgba(60,8,4,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  } else if (kind === 'cloud') {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      const x = s * (0.18 + Math.random() * 0.64), y = s * (0.3 + Math.random() * 0.4);
      const r = s * (0.08 + Math.random() * 0.16);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(245,245,235,0.55)');
      g.addColorStop(1, 'rgba(245,245,235,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function circleTexture(color = 'rgba(0,0,0,0.65)') {
  const s = 64;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, s * .18, s / 2, s / 2, s / 2);
  g.addColorStop(0, color);
  g.addColorStop(.7, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}
