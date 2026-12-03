import { clamp } from './utils.js';

export class InputController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.keys = new Set();
    this.lookX = 0; this.lookY = 0;
    this.joy = { active: false, id: null, x: 0, y: 0, mag: 0 };
    this.aimHeld = false;
    this.touchBreath = false;
    this.enabled = false;
    this.pointerLocked = false;
    this.lookPointer = null;
    this.lastLook = { x: 0, y: 0 };
    this.mouseDown = false;
    this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this.attach();
  }

  setCallbacks(cb) { this.cb = cb; }

  attach() {
    const kd = e => {
      if (!this.enabled) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift', ' ', 'r', 'c', 'e', 'b', 'q', 'z', 'escape'].includes(k)) e.preventDefault();
      if (this.keys.has(k)) return;
      this.keys.add(k);
      if (k === 'r') this.cb.onReload?.();
      if (k === 'c') this.cb.onCrouch?.();
      if (k === 'e') this.cb.onInteract?.();
      if (k === 'b') this.cb.onZero?.();
      if (k === 'q') this.cb.onZoom?.(-1);
      if (k === 'z') this.cb.onScopeToggle?.();
      if (k === 'escape') this.cb.onPause?.();
    };
    const ku = e => { this.keys.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    window.addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (this.pointerLocked) {
        this.lookX += e.movementX || 0;
        this.lookY += e.movementY || 0;
      } else if (this.mouseDown) {
        this.lookX += (e.movementX || 0) * .9;
        this.lookY += (e.movementY || 0) * .9;
      }
    });
    window.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });
    window.addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    window.addEventListener('wheel', e => {
      if (!this.enabled) return;
      this.cb.onZoom?.(e.deltaY > 0 ? -1 : 1);
    }, { passive: true });

    // Canvas: mouse aiming / firing. Touch handled by dedicated zones.
    this.canvas.addEventListener('mousedown', e => {
      if (!this.enabled || this.isTouch) return;
      if (e.button === 0) {
        this.mouseDown = true;
        if (!this.pointerLocked) { try { this.canvas.requestPointerLock?.(); } catch {} }
        this.cb.onFire?.();
      } else if (e.button === 2) {
        this.cb.onScopeToggle?.();
      }
    });
    window.addEventListener('mouseup', e => { if (e.button === 0) this.mouseDown = false; });
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && this.enabled && e.target === this.canvas) {
        // fallback if touch look zone isn't used
      }
    });

    // Virtual joystick
    const stickZone = document.getElementById('stick-zone');
    const knob = document.getElementById('stick-knob');
    if (stickZone) {
      stickZone.addEventListener('pointerdown', e => {
        if (!this.enabled) return;
        e.preventDefault();
        this.joy.active = true; this.joy.id = e.pointerId;
        this.updateStick(e);
        stickZone.setPointerCapture?.(e.pointerId);
      });
      stickZone.addEventListener('pointermove', e => {
        if (!this.joy.active || e.pointerId !== this.joy.id) return;
        e.preventDefault(); this.updateStick(e);
      });
      const end = e => {
        if (e.pointerId !== this.joy.id) return;
        this.joy.active = false; this.joy.id = null; this.joy.x = 0; this.joy.y = 0; this.joy.mag = 0;
        if (knob) knob.style.transform = 'translate(-50%,-50%)';
      };
      stickZone.addEventListener('pointerup', end);
      stickZone.addEventListener('pointercancel', end);
    }

    // Look zone
    const lookZone = document.getElementById('look-zone');
    if (lookZone) {
      lookZone.addEventListener('pointerdown', e => {
        if (!this.enabled) return;
        e.preventDefault();
        this.lookPointer = e.pointerId;
        this.lastLook.x = e.clientX; this.lastLook.y = e.clientY;
        lookZone.setPointerCapture?.(e.pointerId);
      });
      lookZone.addEventListener('pointermove', e => {
        if (e.pointerId !== this.lookPointer) return;
        e.preventDefault();
        const dx = e.clientX - this.lastLook.x, dy = e.clientY - this.lastLook.y;
        this.lastLook.x = e.clientX; this.lastLook.y = e.clientY;
        this.lookX += dx * .42;
        this.lookY += dy * .42;
      });
      const end = e => { if (e.pointerId === this.lookPointer) this.lookPointer = null; };
      lookZone.addEventListener('pointerup', end);
      lookZone.addEventListener('pointercancel', end);
    }

    // Action buttons
    document.querySelectorAll('[data-action]').forEach(btn => {
      const action = btn.dataset.action;
      const down = e => {
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        btn.classList.add('active');
        if (action === 'aim') { this.aimHeld = true; this.cb.onAimStart?.(); }
        else if (action === 'scope') this.cb.onScopeToggle?.();
        else if (action === 'reload') this.cb.onReload?.();
        else if (action === 'crouch') this.cb.onCrouch?.();
        else if (action === 'interact') this.cb.onInteract?.();
        else if (action === 'zero') this.cb.onZero?.();
        else if (action === 'breath') { this.touchBreath = true; }
      };
      const up = e => {
        e.preventDefault();
        btn.classList.remove('active');
        if (action === 'aim') { this.aimHeld = false; this.cb.onAimEnd?.(); }
        if (action === 'breath') this.touchBreath = false;
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', e => { if (action === 'aim' && this.aimHeld && e.buttons === 0) up(e); });
    });

    const fireBtn = document.getElementById('btn-fire');
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', e => {
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        fireBtn.classList.add('active');
        this.cb.onFire?.();
      });
      const up = e => { fireBtn.classList.remove('active'); };
      fireBtn.addEventListener('pointerup', up);
      fireBtn.addEventListener('pointercancel', up);
    }
  }

  updateStick(e) {
    const zone = document.getElementById('stick-zone');
    const knob = document.getElementById('stick-knob');
    const rect = zone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = (e.clientX - cx) / (rect.width * .42);
    let dy = (e.clientY - cy) / (rect.height * .42);
    const mag = Math.min(1, Math.hypot(dx, dy));
    if (mag > 1) { dx /= mag; dy /= mag; }
    this.joy.x = dx; this.joy.y = -dy; this.joy.mag = mag;
    if (knob) {
      const max = rect.width * .32;
      knob.style.transform = `translate(calc(-50% + ${dx * max}px), calc(-50% + ${dy * max}px))`;
    }
  }

  getMove() {
    let x = 0, y = 0;
    if (this.keys.has('d')) x += 1;
    if (this.keys.has('a')) x -= 1;
    if (this.keys.has('w')) y += 1;
    if (this.keys.has('s')) y -= 1;
    if (this.joy.mag > .08) { x = this.joy.x; y = this.joy.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return {
      x, y,
      sprint: this.keys.has('shift') || (this.isTouch && this.joy.mag > .94),
      holdBreath: this.keys.has(' ') || this.touchBreath,
      heldKeys: this.keys
    };
  }

  consumeLook() {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0; this.lookY = 0;
    return out;
  }

  clear() {
    this.keys.clear(); this.joy.active = false; this.joy.x = 0; this.joy.y = 0; this.joy.mag = 0;
    this.lookX = 0; this.lookY = 0; this.aimHeld = false; this.touchBreath = false; this.mouseDown = false;
  }

  setTouchVisible(v) {
    const tc = document.getElementById('touch-controls');
    if (tc) tc.classList.toggle('hidden', !v);
  }
}
