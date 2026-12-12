// Kleine, im Browser erzeugte Texturen (keine Bilddateien nötig).
import * as THREE from 'three';

function rnd(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Holzmaserung in Grautönen (wird mit der Materialfarbe multipliziert) */
export function woodTexture(seed = 1, size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = rnd(seed);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const y = r() * size;
    const w = 1 + r() * 3;
    const l = 150 + Math.floor(r() * 90);
    g.strokeStyle = `rgba(${l},${l},${l},${0.25 + r() * 0.35})`;
    g.lineWidth = w;
    g.beginPath();
    const amp = 2 + r() * 6, f = 0.01 + r() * 0.03, ph = r() * 6;
    for (let x = 0; x <= size; x += 8) {
      const yy = y + Math.sin(x * f + ph) * amp;
      if (x === 0) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
  // Astlöcher
  for (let i = 0; i < 3; i++) {
    const x = r() * size, y = r() * size, rr = 4 + r() * 7;
    const grd = g.createRadialGradient(x, y, 0, x, y, rr * 2);
    grd.addColorStop(0, 'rgba(90,90,90,0.8)');
    grd.addColorStop(1, 'rgba(200,200,200,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, y, rr * 2.4, rr, 0, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** feiner Filz: leichtes Rauschen */
export function feltTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const r = rnd(7);
  for (let i = 0; i < size * size; i++) {
    const v = 225 + Math.floor(r() * 30);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Nachthimmel mit Verlauf und Sternen */
export function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#0b1430');
  grd.addColorStop(0.6, '#1c3160');
  grd.addColorStop(1, '#3f5f8f');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const r = rnd(3);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
    const s = r() < 0.1 ? 2 : 1;
    g.fillRect(r() * 256, r() * 170, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** weicher runder Punkt (Schnee, Funken) */
export function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** weicher Schatten-Fleck */
export function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
