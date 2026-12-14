// Im Browser erzeugte Texturen (keine Bilddateien nötig): Holz, Stein, Dielen, Stoffe, Himmel.
// Viele kommen mit einer passenden Normal-Map, damit Licht die Oberfläche plastisch zeigt.
import * as THREE from 'three';

function rnd(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function tex(c: HTMLCanvasElement, srgb = true, wrap = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Normal-Map aus einem Graustufen-Höhenbild (hell = hoch) */
function normalFrom(src: HTMLCanvasElement, strength = 2): THREE.CanvasTexture {
  const w = src.width, h = src.height;
  const s = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h);
  const out = g.createImageData(w, h);
  const H = (x: number, y: number) => s[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return tex(c, false);
}

/** feines Rauschen über ein Bild legen */
function grain(g: CanvasRenderingContext2D, w: number, h: number, amt: number, r: () => number) {
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amt;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

export interface TexSet {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
}

// ------------------------------------------------------------------ Holz
/** Holzmaserung (hell, wird mit der Materialfarbe multipliziert); Fasern laufen waagerecht */
function woodCanvas(seed: number, size: number) {
  const [c, g] = canvas(size);
  const r = rnd(seed);
  g.fillStyle = '#d6d6d6';
  g.fillRect(0, 0, size, size);
  // breite, weiche Jahresringe
  for (let i = 0; i < 22; i++) {
    const y = r() * size, w = 6 + r() * 22;
    const l = 175 + r() * 60;
    g.fillStyle = `rgba(${l},${l},${l},0.35)`;
    g.beginPath();
    const amp = 3 + r() * 10, f = 0.004 + r() * 0.01, ph = r() * 6;
    g.moveTo(0, y);
    for (let x = 0; x <= size; x += 8) g.lineTo(x, y + Math.sin(x * f + ph) * amp);
    for (let x = size; x >= 0; x -= 8) g.lineTo(x, y + w + Math.sin(x * f + ph + 0.4) * amp);
    g.closePath();
    g.fill();
  }
  // feine Fasern
  for (let i = 0; i < 260; i++) {
    const y = r() * size;
    const l = 120 + Math.floor(r() * 90);
    g.strokeStyle = `rgba(${l},${l},${l},${0.12 + r() * 0.3})`;
    g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    const amp = 1 + r() * 5, f = 0.006 + r() * 0.02, ph = r() * 6;
    const x0 = r() * size * 0.5, x1 = x0 + size * (0.4 + r() * 0.9);
    for (let x = x0; x <= x1; x += 6) {
      const yy = y + Math.sin(x * f + ph) * amp;
      if (x === x0) g.moveTo(x % size, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
  // Äste
  for (let i = 0; i < 2; i++) {
    const x = r() * size, y = r() * size, rr = 3 + r() * 5;
    for (let k = 4; k >= 0; k--) {
      g.strokeStyle = `rgba(110,110,110,${0.15 + (4 - k) * 0.08})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(x, y, rr * (1 + k * 0.7) * 2.2, rr * (1 + k * 0.5), 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(95,95,95,0.4)';
    g.beginPath();
    g.ellipse(x, y, rr * 1.6, rr * 0.8, 0, 0, Math.PI * 2);
    g.fill();
  }
  grain(g, size, size, 14, r);
  return c;
}

const woodCache = new Map<string, TexSet>();
export function woodSet(seed = 1, size = 512): TexSet {
  const k = seed + ':' + size;
  let s = woodCache.get(k);
  if (!s) {
    const c = woodCanvas(seed, size);
    s = { map: tex(c), normal: normalFrom(c, 1.2) };
    woodCache.set(k, s);
  }
  return s;
}

/** nur die Farbtextur (eigene Kopie, damit repeat frei gesetzt werden kann) */
export function woodTexture(seed = 1, size = 512): THREE.CanvasTexture {
  const t = woodSet(seed, size).map.clone();
  t.needsUpdate = true;
  return t;
}

/** Rundholz: Fasern entlang der Länge (v), Rinde in Streifen, Hobelspuren */
export function logSet(seed = 4): TexSet {
  const W = 256, H = 512;
  const [c, g] = canvas(W, H);
  const r = rnd(seed);
  g.fillStyle = '#cfcfcf';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) {
    const x = r() * W, l = 110 + r() * 110;
    g.strokeStyle = `rgba(${l},${l},${l},${0.15 + r() * 0.35})`;
    g.lineWidth = 0.8 + r() * 2.4;
    g.beginPath();
    const amp = 1 + r() * 4, f = 0.01 + r() * 0.02, ph = r() * 6;
    for (let y = 0; y <= H; y += 6) {
      const xx = x + Math.sin(y * f + ph) * amp;
      if (y === 0) g.moveTo(xx, y);
      else g.lineTo(xx, y);
    }
    g.stroke();
  }
  // Rindenreste (schmal, längs)
  for (let i = 0; i < 14; i++) {
    const x = r() * W, y = r() * H, w = 2 + r() * 5, h = 30 + r() * 110;
    g.fillStyle = `rgba(80,80,80,${0.12 + r() * 0.2})`;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Astansätze
  for (let i = 0; i < 3; i++) {
    const x = r() * W, y = r() * H, rr = 3 + r() * 4;
    g.fillStyle = 'rgba(70,70,70,0.55)';
    g.beginPath();
    g.ellipse(x, y, rr, rr * 1.3, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(100,100,100,0.4)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x, y, rr * 2, rr * 3, 0, 0, Math.PI * 2);
    g.stroke();
  }
  grain(g, W, H, 18, r);
  return { map: tex(c), normal: normalFrom(c, 2.2) };
}

/** Stirnseite eines Stamms: Jahresringe, Risse, Rinde am Rand */
export function logEndTexture(seed = 2): THREE.CanvasTexture {
  const S = 128;
  const [c, g] = canvas(S);
  const r = rnd(seed);
  const cx = S / 2 + (r() - 0.5) * 10, cy = S / 2 + (r() - 0.5) * 10;
  g.fillStyle = '#c9a274';
  g.fillRect(0, 0, S, S);
  for (let k = 26; k > 0; k--) {
    const rr = (k / 26) * (S / 2 - 6);
    g.strokeStyle = k % 2 ? 'rgba(140,90,50,0.55)' : 'rgba(215,175,120,0.4)';
    g.lineWidth = 1.6;
    g.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.2) {
      const w = rr * (1 + Math.sin(a * 3 + k) * 0.03);
      const x = cx + Math.cos(a) * w, y = cy + Math.sin(a) * w;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(60,35,20,0.7)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 2; i++) {
    const a = r() * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
    g.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
    g.stroke();
  }
  g.strokeStyle = '#4a2e1b';
  g.lineWidth = 8;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2);
  g.stroke();
  grain(g, S, S, 16, r);
  return tex(c, true, false);
}

// ------------------------------------------------------------------ Stein
/** Bruchsteinmauer mit Fugen: runde, unterschiedlich große Steine in Reihen */
export function stoneWallSet(seed = 9, W = 1024, Hh = 1024): TexSet {
  const r = rnd(seed);
  const [c, g] = canvas(W, Hh);
  const [hc, hg] = canvas(W, Hh);
  g.fillStyle = '#6f6a63';
  g.fillRect(0, 0, W, Hh);
  hg.fillStyle = '#202020';
  hg.fillRect(0, 0, W, Hh);
  const tones = [[148, 140, 130], [165, 156, 143], [128, 122, 116], [176, 164, 146], [139, 128, 112], [120, 116, 112], [158, 146, 128]];
  let y = 0;
  while (y < Hh + 40) {
    const rowH = 70 + r() * 50;
    let x = -r() * 80;
    while (x < W + 40) {
      const w = 90 + r() * 110;
      const cx = x + w / 2, cy = y + rowH / 2;
      const rx = w / 2 - 6 - r() * 4, ry = rowH / 2 - 6 - r() * 4;
      const t = tones[Math.floor(r() * tones.length)];
      const rot = (r() - 0.5) * 0.25;
      // ein leicht unregelmäßiger, runder Stein
      const pts: [number, number][] = [];
      const n = 14;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const j = 0.86 + r() * 0.18;
        pts.push([Math.cos(a) * rx * j, Math.sin(a) * ry * j]);
      }
      const path = (ctx: CanvasRenderingContext2D) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.beginPath();
        for (let k = 0; k <= n; k++) {
          const p = pts[k % n], q = pts[(k + 1) % n];
          const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
          if (k === 0) ctx.moveTo(mx, my);
          else ctx.quadraticCurveTo(p[0], p[1], mx, my);
        }
        ctx.closePath();
      };
      // Farbe mit Rundung (Licht von oben links)
      path(g);
      const grd = g.createRadialGradient(-rx * 0.35, -ry * 0.4, 2, 0, 0, Math.max(rx, ry) * 1.1);
      grd.addColorStop(0, `rgb(${t[0] + 26},${t[1] + 24},${t[2] + 22})`);
      grd.addColorStop(0.65, `rgb(${t[0]},${t[1]},${t[2]})`);
      grd.addColorStop(1, `rgb(${t[0] - 40},${t[1] - 40},${t[2] - 38})`);
      g.fillStyle = grd;
      g.fill();
      g.restore();
      // Flecken
      for (let k = 0; k < 5; k++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '60,55,50' : '200,190,170'},${0.06 + r() * 0.08})`;
        g.beginPath();
        g.arc(cx + (r() - 0.5) * rx, cy + (r() - 0.5) * ry, 4 + r() * 12, 0, Math.PI * 2);
        g.fill();
      }
      // Höhe: Kuppel
      path(hg);
      const hgrd = hg.createRadialGradient(0, 0, 1, 0, 0, Math.max(rx, ry));
      hgrd.addColorStop(0, '#f0f0f0');
      hgrd.addColorStop(0.7, '#c0c0c0');
      hgrd.addColorStop(1, '#606060');
      hg.fillStyle = hgrd;
      hg.fill();
      hg.restore();
      x += w + 4 + r() * 6;
    }
    y += rowH + 3;
  }
  grain(g, W, Hh, 22, r);
  grain(hg, W, Hh, 26, r);
  return { map: tex(c), normal: normalFrom(hc, 5) };
}

// ------------------------------------------------------------------ Boden, Stoffe
/** Dielenboden: Bretter entlang v, versetzte Stöße, dunkle Fugen */
export function floorSet(seed = 21, nails = true): TexSet {
  const W = 512, H = 1024;
  const [c, g] = canvas(W, H);
  const [hc, hg] = canvas(W, H);
  const r = rnd(seed);
  const wood = woodCanvas(seed + 3, 512);
  const boards = 4, bw = W / boards;
  hg.fillStyle = '#d0d0d0';
  hg.fillRect(0, 0, W, H);
  for (let b = 0; b < boards; b++) {
    let y = nails ? -r() * H : -1;
    while (y < H) {
      const len = nails ? 380 + r() * 500 : H * 2; // Tischplatte: durchgehende Bretter
      const l = nails ? 0.82 + r() * 0.3 : 0.88 + r() * 0.18;
      g.save();
      g.beginPath();
      g.rect(b * bw, y, bw, len);
      g.clip();
      g.translate(b * bw + bw, y);
      g.rotate(Math.PI / 2);
      for (let o = -r() * 200; o < len; o += 900) g.drawImage(wood, o, 0, 912, bw);
      g.restore();
      g.fillStyle = `rgba(${l > 1 ? '255,255,255' : '0,0,0'},${Math.abs(1 - l) * 0.6})`;
      g.fillRect(b * bw, y, bw, len);
      // Stoß
      g.fillStyle = 'rgba(30,20,12,0.85)';
      g.fillRect(b * bw, y + len - 2, bw, 3);
      hg.fillStyle = '#303030';
      hg.fillRect(b * bw, y + len - 2, bw, 3);
      // Nägel
      for (const nx of nails ? [0.2, 0.8] : []) {
        g.fillStyle = 'rgba(40,30,25,0.8)';
        g.beginPath();
        g.arc(b * bw + bw * nx, y + 14, 2.2, 0, Math.PI * 2);
        g.fill();
      }
      y += len;
    }
    g.fillStyle = 'rgba(25,16,10,0.9)';
    g.fillRect(b * bw, 0, 3, H);
    hg.fillStyle = '#202020';
    hg.fillRect(b * bw, 0, 4, H);
  }
  return { map: tex(c), normal: normalFrom(hc, 3) };
}

/** gewebter Filz / Stoff: feine Kreuzstruktur */
export function feltSet(seed = 7, size = 256): TexSet {
  const [c, g] = canvas(size);
  const r = rnd(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = (Math.sin(x * 1.6) * Math.sin(y * 1.6)) * 6;
      const v = 222 + weave + (r() - 0.5) * 22;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // weiche Wolken (Filz ist nie ganz gleichmäßig)
  for (let i = 0; i < 40; i++) {
    const x = r() * size, y = r() * size, rr = 10 + r() * 30;
    const grd = g.createRadialGradient(x, y, 0, x, y, rr);
    const l = r() < 0.5 ? 0 : 255;
    grd.addColorStop(0, `rgba(${l},${l},${l},0.05)`);
    grd.addColorStop(1, `rgba(${l},${l},${l},0)`);
    g.fillStyle = grd;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  return { map: tex(c), normal: normalFrom(c, 0.9) };
}

/** feiner Filz (Rückwärtskompatibel) */
export function feltTexture(): THREE.CanvasTexture {
  const t = feltSet().map.clone();
  t.needsUpdate = true;
  t.repeat.set(4, 4);
  return t;
}

/** Karo-Wollstoff (Sessel, Decke) */
export function plaidTexture(base: string, a: string, b: string, seed = 5): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S);
  const r = rnd(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const bands: [number, number, string, number][] = [
    [20, 46, a, 0.75], [120, 14, b, 0.8], [150, 46, a, 0.75], [210, 6, '#f3e3c3', 0.7],
  ];
  for (const [p, w, col, al] of bands) {
    g.globalAlpha = al * 0.6;
    g.fillStyle = col;
    g.fillRect(0, p, S, w);
    g.fillRect(p, 0, w, S);
  }
  g.globalAlpha = 1;
  // Twill-Linien
  g.strokeStyle = 'rgba(0,0,0,0.08)';
  g.lineWidth = 1;
  for (let i = -S; i < S; i += 4) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + S, S);
    g.stroke();
  }
  grain(g, S, S, 20, r);
  return tex(c);
}

/** Webteppich im Hütten-Stil: Bordüren, Rauten, Zickzack */
export function rugTexture(): THREE.CanvasTexture {
  const W = 512, H = 768;
  const [c, g] = canvas(W, H);
  const r = rnd(13);
  const red = '#8e2a2e', cream = '#ead9b5', dark = '#3a2420', gold = '#c98d3a';
  g.fillStyle = red;
  g.fillRect(0, 0, W, H);
  const frame = (m: number, col: string, w: number) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.strokeRect(m, m, W - m * 2, H - m * 2);
  };
  frame(18, dark, 16);
  frame(38, cream, 10);
  frame(54, gold, 4);
  // Zickzack-Bordüre
  g.fillStyle = cream;
  for (let side = 0; side < 2; side++) {
    const y0 = side ? H - 92 : 70;
    for (let x = 70; x < W - 70; x += 28) {
      g.beginPath();
      g.moveTo(x, y0 + 22);
      g.lineTo(x + 14, y0);
      g.lineTo(x + 28, y0 + 22);
      g.closePath();
      g.fill();
    }
  }
  // Rauten in der Mitte
  const diamond = (cx: number, cy: number, s: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(cx, cy - s);
    g.lineTo(cx + s * 0.7, cy);
    g.lineTo(cx, cy + s);
    g.lineTo(cx - s * 0.7, cy);
    g.closePath();
    g.fill();
  };
  for (const cy of [H * 0.32, H * 0.5, H * 0.68]) {
    diamond(W / 2, cy, 70, cream);
    diamond(W / 2, cy, 50, dark);
    diamond(W / 2, cy, 30, gold);
    diamond(W / 2, cy, 12, cream);
    for (const dx of [-150, 150]) {
      diamond(W / 2 + dx, cy, 34, cream);
      diamond(W / 2 + dx, cy, 18, red);
    }
  }
  // Webstruktur
  for (let y = 0; y < H; y += 3) {
    g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.05})`;
    g.fillRect(0, y, W, 1);
  }
  grain(g, W, H, 26, r);
  return tex(c, true, false);
}

// ------------------------------------------------------------------ Draußen
/** Nachthimmel: Verlauf, Sterne mit Schein, Polarlicht, Bergketten mit Schnee */
export function skyTexture(): THREE.CanvasTexture {
  const W = 1024, H = 512;
  const [c, g] = canvas(W, H);
  const r = rnd(3);
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#060b1f');
  grd.addColorStop(0.45, '#13244d');
  grd.addColorStop(0.75, '#2c4a80');
  grd.addColorStop(1, '#5f7fae');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // Polarlicht
  for (let k = 0; k < 3; k++) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const y0 = 90 + k * 35;
    for (let x = 0; x < W; x += 3) {
      const yy = y0 + Math.sin(x * 0.006 + k * 1.7) * 40 + Math.sin(x * 0.017 + k) * 12;
      const h = 60 + Math.sin(x * 0.01 + k * 2) * 30;
      const a = 0.05 + 0.04 * Math.sin(x * 0.02 + k * 4);
      const lg = g.createLinearGradient(0, yy - h, 0, yy);
      lg.addColorStop(0, 'rgba(80,255,190,0)');
      lg.addColorStop(0.8, `rgba(80,255,190,${a})`);
      lg.addColorStop(1, 'rgba(80,255,190,0)');
      g.fillStyle = lg;
      g.fillRect(x, yy - h, 3, h);
    }
    g.restore();
  }
  // Sterne
  for (let i = 0; i < 420; i++) {
    const x = r() * W, y = r() * H * 0.7, s = r() < 0.06 ? 1.8 : r() < 0.3 ? 1.1 : 0.6;
    if (s > 1.5) {
      const sg = g.createRadialGradient(x, y, 0, x, y, 6);
      sg.addColorStop(0, 'rgba(255,255,255,0.5)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg;
      g.fillRect(x - 6, y - 6, 12, 12);
    }
    g.fillStyle = `rgba(255,${240 + r() * 15},${220 + r() * 35},${0.4 + r() * 0.6})`;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  // Bergketten (hinten heller, vorne dunkler), mit Schneekappen
  const ridge = (base: number, amp: number, col: string, snow: string, seed2: number) => {
    const rr = rnd(seed2);
    const pts: [number, number][] = [];
    let y = base;
    for (let x = -20; x <= W + 20; x += 18) {
      y += (rr() - 0.5) * amp;
      y = Math.max(base - amp * 2.2, Math.min(base + amp * 0.6, y));
      pts.push([x, y]);
    }
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-20, H);
    for (const [x, yy] of pts) g.lineTo(x, yy);
    g.lineTo(W + 20, H);
    g.closePath();
    g.fill();
    // Schnee auf den Gipfeln
    g.fillStyle = snow;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, yy] = pts[i];
      if (yy < pts[i - 1][1] && yy < pts[i + 1][1]) {
        g.beginPath();
        g.moveTo(pts[i - 1][0] + 6, pts[i - 1][1] + 10);
        g.lineTo(x, yy);
        g.lineTo(pts[i + 1][0] - 6, pts[i + 1][1] + 10);
        g.lineTo(x + 3, yy + 22);
        g.closePath();
        g.fill();
      }
    }
  };
  ridge(H * 0.72, 38, '#3e5a86', 'rgba(220,232,250,0.85)', 31);
  ridge(H * 0.8, 30, '#2a4168', 'rgba(205,220,242,0.8)', 47);
  const mist = g.createLinearGradient(0, H * 0.7, 0, H);
  mist.addColorStop(0, 'rgba(160,190,230,0)');
  mist.addColorStop(1, 'rgba(160,190,230,0.35)');
  g.fillStyle = mist;
  g.fillRect(0, H * 0.7, W, H * 0.3);
  return tex(c, true, false);
}

/** Bild an der Wand: Berg mit Tannen und Sonnenuntergang */
export function paintingTexture(): THREE.CanvasTexture {
  const W = 256, H = 192;
  const [c, g] = canvas(W, H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f4b26a');
  sky.addColorStop(0.55, '#e7785a');
  sky.addColorStop(1, '#7a4a6a');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff1c9';
  g.beginPath();
  g.arc(170, 70, 18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#5b4a78';
  g.beginPath();
  g.moveTo(0, 150);
  g.lineTo(80, 60);
  g.lineTo(120, 95);
  g.lineTo(160, 50);
  g.lineTo(256, 140);
  g.lineTo(256, 192);
  g.lineTo(0, 192);
  g.fill();
  g.fillStyle = '#f6ece0';
  g.beginPath();
  g.moveTo(80, 60);
  g.lineTo(95, 78);
  g.lineTo(84, 74);
  g.lineTo(70, 72);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(160, 50);
  g.lineTo(178, 68);
  g.lineTo(162, 64);
  g.lineTo(148, 62);
  g.closePath();
  g.fill();
  g.fillStyle = '#2d3b3a';
  for (let i = 0; i < 14; i++) {
    const x = i * 20 + (i % 3) * 4, h = 30 + (i % 4) * 9;
    g.beginPath();
    g.moveTo(x - 8, 192);
    g.lineTo(x, 192 - h - 30);
    g.lineTo(x + 8, 192);
    g.fill();
  }
  const r = rnd(8);
  grain(g, W, H, 18, r);
  return tex(c, true, false);
}

/** Frost in den Ecken einer Scheibe */
export function frostTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S);
  const r = rnd(17);
  for (const [cx, cy] of [[0, 0], [S, 0], [0, S], [S, S]]) {
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, S * 0.5);
    grd.addColorStop(0, 'rgba(235,245,255,0.55)');
    grd.addColorStop(0.6, 'rgba(235,245,255,0.12)');
    grd.addColorStop(1, 'rgba(235,245,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  }
  g.strokeStyle = 'rgba(245,250,255,0.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const corner = [[0, 0], [S, 0], [0, S], [S, S]][i % 4];
    let x = corner[0] + (r() - 0.5) * 60, y = corner[1] + (r() - 0.5) * 60;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (r() - 0.5) * 30;
      y += (r() - 0.5) * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return tex(c, true, false);
}

/** weicher, warmer Lichtschein (Kerzen, Laterne, Mond) */
export function glowTexture(inner = 'rgba(255,214,140,1)', outer = 'rgba(255,140,40,0)'): THREE.CanvasTexture {
  const S = 128;
  const [c, g] = canvas(S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.45)'));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  return tex(c, true, false);
}

/** Buchrücken in vielen Farben (für das Regal) */
export function booksTexture(): THREE.CanvasTexture {
  const W = 512, H = 128;
  const [c, g] = canvas(W, H);
  const r = rnd(29);
  const cols = ['#7a2b2b', '#2f4f6f', '#3f6b45', '#8a6a2f', '#5a3a6a', '#a4562c', '#2b2b3a', '#6b4a2a'];
  let x = 0;
  while (x < W) {
    const w = 14 + r() * 22, h = H * (0.72 + r() * 0.28);
    const col = cols[Math.floor(r() * cols.length)];
    g.fillStyle = col;
    g.fillRect(x, H - h, w - 1, h);
    g.fillStyle = 'rgba(255,220,150,0.55)';
    g.fillRect(x + 2, H - h + 10, w - 5, 2);
    g.fillRect(x + 2, H - 14, w - 5, 2);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(x + w - 4, H - h, 3, h);
    x += w;
  }
  grain(g, W, H, 14, r);
  return tex(c, true, false);
}

/** Würfelauge als Mulde: Schatten oben links, Licht unten rechts (weiß, wird eingefärbt) */
export function pipTexture(): THREE.CanvasTexture {
  const S = 64;
  const [c, g] = canvas(S);
  const grd = g.createRadialGradient(S * 0.58, S * 0.6, 2, S / 2, S / 2, S / 2);
  grd.addColorStop(0, '#d9d9d9');
  grd.addColorStop(0.7, '#bdbdbd');
  grd.addColorStop(0.92, '#6a6a6a');
  grd.addColorStop(1, '#ffffff');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  g.fill();
  // Innenschatten oben links
  g.save();
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  g.clip();
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(S / 2 + 3, S / 2 + 3, S / 2 - 1, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** weicher runder Punkt (Schnee, Funken) */
export function dotTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(32);
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** weicher Schatten-Fleck */
export function blobTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
