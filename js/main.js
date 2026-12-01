import { Game } from './game.js';

const boot = async () => {
  try {
    const game = new Game();
    window.__game = game;
    await game.init();
  } catch (error) {
    console.error(error);
    const status = document.getElementById('loading-status');
    if (status) {
      status.textContent = 'WEBGL INITIALIZATION FAILED — TRY A DIFFERENT BROWSER';
      status.style.color = '#ff5a1f';
    }
  }
};

boot();
