// Store-Bilder (Thumbnails) aus der echten Spielszene: Brett mitten in einer Partie, Würfel in der Luft,
// zwei Hütten-Gegner und das Logo. Aufruf: /tools/thumb.html?f=land (1920x1080) | port (800x1200) | sq (800x800)
import '../src/style.css';
import * as THREE from 'three';
import { Stage } from '../src/scene/stage.ts';
import { Board } from '../src/scene/board.ts';
import { Dice } from '../src/scene/dice.ts';
import { boardTheme, checkerTheme, diceTheme } from '../src/scene/themes.ts';
import { renderAvatars } from '../src/scene/avatars.ts';
import type { Pos } from '../src/core/rules.ts';

type Fmt = 'land' | 'port' | 'sq';
const f = (new URLSearchParams(location.search).get('f') || 'land') as Fmt;
const SIZE: Record<Fmt, [number, number]> = { land: [1920, 1080], port: [800, 1200], sq: [800, 800] };
const [W, H] = SIZE[f];
document.documentElement.style.cssText = `width:${W}px;height:${H}px`;
document.body.style.cssText = `width:${W}px;height:${H}px;position:relative;overflow:hidden`;
const app = document.getElementById('app')!;
app.style.cssText = `position:absolute;inset:0;width:${W}px;height:${H}px`;

const stage = new Stage(app);
stage.renderer.setPixelRatio(1);
stage.renderer.setSize(W, H);
stage.camera.aspect = W / H;
const board = new Board();
const dice = new Dice();
stage.scene.add(board.group);
board.group.add(dice.group);
board.applyTheme(boardTheme('walnut'), checkerTheme('classic'));
dice.applyTheme(diceTheme('ivory'));

// Mitten in der Partie: ein dunkler Stein wurde gerade geschlagen und liegt auf der Bar
const a0 = new Array(25).fill(0);
const a1 = new Array(25).fill(0);
Object.assign(a0, { 5: 4, 4: 2, 3: 2, 7: 3, 12: 3, 15: 1 });
Object.assign(a1, { 5: 3, 6: 2, 7: 2, 12: 4, 18: 2, 23: 1, 24: 1 });
const pos: Pos = { b: [a0, a1] };
board.sync(pos);
board.update(0.016);

// ein heller Stein fliegt gerade auf seinen Platz
const chk = (board as unknown as { checkers: { side: number; obj: THREE.Group }[] }).checkers;
const flyer = chk.filter((c) => c.side === 0)[14];
const P = Number(new URLSearchParams(location.search).get('fly') || '1');
if (P) {
  flyer.obj.position.set(2.2, 1.35, 1.9);
  flyer.obj.rotation.set(0.5, 0, -0.35);
}

// Würfel: Pasch 6-6 in der Luft, die Sechs zeigt zur Kamera (wird nach dem Setzen der Kamera ausgerichtet)
const dd = (dice as unknown as { dice: { obj: THREE.Group }[] }).dice;
function aimDice() {
  board.group.updateMatrixWorld(true);
  dd.forEach((d, i) => {
    d.obj.visible = true;
    d.obj.position.set(3.4 + i * 1.25, 1.6 + i * 0.55, 0.6 - i * 0.7);
    d.obj.updateMatrixWorld(true);
    const wp = d.obj.getWorldPosition(new THREE.Vector3());
    const toCam = stage.camera.position.clone().sub(wp).normalize();
    // Mischung aus "nach oben" und "zur Kamera", damit es nach Wurf und nicht nach Ausstellung aussieht
    const dir = toCam.lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    const twist = new THREE.Quaternion().setFromAxisAngle(dir, i ? 0.5 : -0.35);
    d.obj.quaternion.copy(twist.multiply(q));
  });
}

// Kamera je Format
const CAM: Record<Fmt, { p: [number, number, number]; t: [number, number, number]; fov: number }> = {
  land: { p: [-3.2, 12.5, 14.5], t: [-3.6, -0.6, 0.6], fov: 40 },
  // Hochformat: Kamera schaut von der Seite, die lange Brettachse läuft senkrecht durchs Bild
  port: { p: [12.5, 16, 1.2], t: [-0.8, -0.6, 0.3], fov: 52 },
  sq: { p: [-1.2, 14, 13.5], t: [-0.6, -0.4, -1.4], fov: 44 },
};
const cfg = CAM[f];
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
stage.camera.position.set(num('cx', cfg.p[0]), num('cy', cfg.p[1]), num('cz', cfg.p[2]));
stage.camera.fov = num('fov', cfg.fov);
stage.camera.lookAt(num('tx', cfg.t[0]), num('ty', cfg.t[1]), num('tz', cfg.t[2]));
stage.camera.updateProjectionMatrix();
(stage as unknown as { camT: number }).camT = 1;
// Tasse/Laterne/Zapfen würden am Bildrand abgeschnitten
(stage as unknown as { tableProps: THREE.Object3D[] }).tableProps.forEach((o) => (o.visible = false));
aimDice();
stage.onResize = null;
for (let i = 0; i < 40; i++) stage.update(1 / 30);

// Gegner-Porträts (3D-Köpfe aus dem Spiel)
const av = renderAvatars(stage.renderer, ['fox', 'yeti'], 520);
stage.renderer.setSize(W, H);
stage.render();

const ov = document.getElementById('ov')!;
ov.style.cssText = `position:absolute;inset:0;pointer-events:none`;
const logoSize: Record<Fmt, number> = { land: 150, port: 104, sq: 96 };
const L = logoSize[f];
ov.innerHTML = `
  <style>
    .tl { position:absolute; display:flex; flex-direction:column; align-items:center; line-height:.9; }
    .tl .l1 { font-size:${L}px !important; -webkit-text-stroke:${Math.round(L / 6.2)}px var(--ink) !important; text-shadow:0 ${Math.round(L / 14)}px 0 var(--ink), 0 ${Math.round(L / 6)}px ${Math.round(L / 3)}px rgba(20,8,2,.55) !important; }
    .tl .l2 { font-size:${Math.round(L * 0.5)}px !important; -webkit-text-stroke:${Math.round(L / 14)}px var(--ink) !important; border-width:${Math.max(4, Math.round(L / 28))}px !important; margin:${Math.round(L / 10)}px 0 0 !important; padding:${Math.round(L / 30)}px ${Math.round(L / 6)}px ${Math.round(L / 18)}px !important; box-shadow: inset 0 4px 0 rgba(255,255,255,.5), 0 ${Math.round(L / 20)}px 0 var(--ink) !important; }
    .tl .l2 i { width:${Math.round(L / 3.6)}px !important; height:${Math.round(L / 3.6)}px !important; border-width:${Math.max(3, Math.round(L / 40))}px !important; }
    .face { position:absolute; border-radius:50%; border:${Math.round(L / 18)}px solid var(--ink); box-shadow:0 ${Math.round(L / 16)}px 0 var(--ink), 0 20px 40px rgba(20,8,2,.45); overflow:hidden; }
    .face img { width:100%; height:100%; display:block; }
    .vs { position:absolute; font-family:var(--display); color:var(--gold); -webkit-text-stroke:${Math.round(L / 9)}px var(--ink); paint-order:stroke fill; text-shadow:0 ${Math.round(L / 16)}px 0 var(--ink); transform:rotate(-8deg); }
    .glow { position:absolute; inset:0; background:radial-gradient(ellipse at var(--gx) var(--gy), rgba(36,18,8,0) 30%, rgba(36,18,8,.55) 100%), var(--side, none); }
  </style>
  <div class="glow"></div>
  <div class="tl logo"><span class="l1">Backgammon</span><span class="l2"><i></i>Lodge<i></i></span></div>
  <div class="face f1" style="background:#c4622d"><img src="${av.fox}" alt=""></div>
  <div class="face f2" style="background:#2a6f8f"><img src="${av.yeti}" alt=""></div>
  <span class="vs">VS</span>`;
const place = (sel: string, css: string) => ((ov.querySelector(sel) as HTMLElement).style.cssText += css);
if (f === 'land') {
  ov.style.setProperty('--gx', '62%');
  ov.style.setProperty('--gy', '50%');
  ov.style.setProperty('--side', 'linear-gradient(100deg, rgba(36,18,8,.7) 0%, rgba(36,18,8,.35) 26%, rgba(36,18,8,0) 40%)');
  place('.tl', 'left:70px;top:90px;');
  place('.f1', 'left:110px;bottom:70px;width:300px;height:300px;transform:rotate(-6deg)');
  place('.f2', 'left:470px;bottom:110px;width:300px;height:300px;transform:scaleX(-1) rotate(-6deg)');
  place('.vs', 'left:375px;bottom:300px;font-size:120px');
} else if (f === 'port') {
  ov.style.setProperty('--gx', '50%');
  ov.style.setProperty('--gy', '58%');
  ov.style.setProperty('--side', 'linear-gradient(180deg, rgba(36,18,8,.65) 0%, rgba(36,18,8,0) 24%)');
  place('.tl', 'left:0;right:0;top:60px;');
  place('.f1', 'left:60px;bottom:60px;width:250px;height:250px;transform:rotate(-6deg)');
  place('.f2', 'right:60px;bottom:90px;width:250px;height:250px;transform:scaleX(-1) rotate(-6deg)');
  place('.vs', 'left:0;right:0;text-align:center;bottom:170px;font-size:100px');
} else {
  ov.style.setProperty('--gx', '50%');
  ov.style.setProperty('--gy', '62%');
  ov.style.setProperty('--side', 'linear-gradient(180deg, rgba(36,18,8,.65) 0%, rgba(36,18,8,0) 30%)');
  place('.tl', 'left:0;right:0;top:40px;');
  place('.f1', 'left:40px;bottom:40px;width:200px;height:200px;transform:rotate(-6deg)');
  place('.f2', 'right:40px;bottom:60px;width:200px;height:200px;transform:scaleX(-1) rotate(-6deg)');
  place('.vs', 'left:0;right:0;text-align:center;bottom:120px;font-size:84px');
}
(window as unknown as { __ready: boolean }).__ready = true;
