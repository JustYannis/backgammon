import './style.css';
import { platform } from './sdk.ts';
import { Game } from './game.ts';

async function start() {
  await platform.init();
  platform.loadingStart();
  const game = new Game(document.getElementById('app')!);
  // Schriften abwarten, damit nichts springt
  try {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* egal */
  }
  platform.loadingStop();
  game.boot();
  // nur für Tests: im Release-Build ist das Spiel-Objekt nicht von außen erreichbar
  if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE === '1') (window as unknown as { __game: Game }).__game = game;
}

start();
