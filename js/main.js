import { Game } from './game.js';

function showFatal(message, detail) {
  const loading = document.getElementById('loading');
  if (loading) {
    loading.classList.remove('hidden');
    const status = document.getElementById('load-status');
    if (status) status.textContent = message;
    const fill = document.getElementById('load-fill');
    if (fill) { fill.style.width = '100%'; fill.style.background = '#d74834'; }
  }
  const box = document.createElement('pre');
  box.style.cssText = 'position:absolute;left:50%;top:62%;transform:translateX(-50%);max-width:80vw;max-height:30vh;overflow:auto;font:11px/1.5 monospace;color:#c8c4b2;background:rgba(0,0,0,.5);padding:12px;z-index:1000;white-space:pre-wrap;';
  box.textContent = detail || '';
  document.getElementById('app')?.appendChild(box);
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

window.addEventListener('error', e => {
  console.error('[LONGSHOT]', e.error || e.message);
});

window.addEventListener('unhandledrejection', e => {
  console.error('[LONGSHOT] unhandled', e.reason);
});

try {
  if (!hasWebGL()) {
    showFatal('WEBGL UNAVAILABLE', 'This browser or device does not expose a WebGL context. Enable hardware acceleration or try another browser.');
  } else {
    const canvas = document.getElementById('game');
    const game = new Game(canvas);
    window.game = game;
  }
} catch (err) {
  console.error('[LONGSHOT] boot failed', err);
  showFatal('BOOT FAILURE', err && (err.stack || err.message || String(err)));
}
