// Porträts der Figuren: kleine Low-Poly-Köpfe, einmal beim Start gerendert und als Bild gespeichert.
import * as THREE from 'three';
import type { Animal } from '../characters.ts';

const flat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true });

function ico(r: number, mat: THREE.Material, detail = 1) {
  return new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat);
}

function eyes(g: THREE.Group, x: number, y: number, z: number, size = 0.13, white = true) {
  const black = flat(0x15100e, 0.3);
  const wm = flat(0xffffff, 0.4);
  for (const sx of [-1, 1]) {
    if (white) {
      const w = ico(size * 1.45, wm, 1);
      w.position.set(sx * x, y, z - 0.02);
      w.scale.z = 0.6;
      g.add(w);
    }
    const e = ico(size, black, 1);
    e.position.set(sx * x, y, z + 0.04);
    g.add(e);
    const hl = ico(size * 0.35, wm, 0);
    hl.position.set(sx * x + size * 0.35, y + size * 0.4, z + size * 0.9);
    g.add(hl);
  }
}

function scarf(g: THREE.Group, color: number, y = -0.95) {
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.24, 5, 10), flat(color));
  t.rotation.x = Math.PI / 2;
  t.position.y = y;
  g.add(t);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.7, 0.14), flat(color));
  tail.position.set(0.38, y - 0.4, 0.62);
  tail.rotation.z = 0.25;
  g.add(tail);
}

function beanie(g: THREE.Group, color: number, y = 0.72) {
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.86, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), flat(color));
  cap.position.y = y;
  g.add(cap);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.26, 10), flat(0xf2ead8));
  band.position.y = y + 0.05;
  g.add(band);
  const pom = ico(0.24, flat(0xf2ead8), 0);
  pom.position.y = y + 0.92;
  g.add(pom);
}

export function buildHead(a: Animal): THREE.Group {
  const g = new THREE.Group();
  switch (a) {
    case 'penguin': {
      const h = ico(1, flat(0x1f2430));
      h.scale.set(1, 1.05, 0.95);
      g.add(h);
      const face = ico(0.78, flat(0xf4f1ea));
      face.position.set(0, -0.12, 0.38);
      face.scale.set(1, 0.95, 0.7);
      g.add(face);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 5), flat(0xf29a2e));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, -0.22, 1.08);
      g.add(beak);
      eyes(g, 0.32, 0.08, 0.92, 0.11);
      beanie(g, 0xd9473a);
      scarf(g, 0x2f7fd1);
      break;
    }
    case 'hare': {
      const h = ico(0.95, flat(0xd9d4cc));
      h.scale.set(1, 0.95, 0.95);
      g.add(h);
      for (const sx of [-1, 1]) {
        const ear = ico(0.3, flat(0xd9d4cc), 1);
        ear.scale.set(0.8, 3.2, 0.5);
        ear.position.set(sx * 0.38, 1.45, -0.1);
        ear.rotation.z = -sx * 0.18;
        g.add(ear);
        const inner = ico(0.2, flat(0xe8a4b0), 1);
        inner.scale.set(0.7, 3.4, 0.3);
        inner.position.set(sx * 0.38, 1.45, 0.05);
        inner.rotation.z = -sx * 0.18;
        g.add(inner);
        const cheek = ico(0.36, flat(0xf2eee8), 1);
        cheek.position.set(sx * 0.24, -0.38, 0.72);
        g.add(cheek);
      }
      const nose = ico(0.12, flat(0xd96f86), 0);
      nose.position.set(0, -0.18, 0.98);
      g.add(nose);
      eyes(g, 0.38, 0.15, 0.78, 0.12);
      scarf(g, 0x8e5bd1);
      break;
    }
    case 'fox': {
      const h = ico(0.95, flat(0xd9682a));
      g.add(h);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 6), flat(0xf3eadc));
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.32, 0.95);
      g.add(snout);
      const nose = ico(0.11, flat(0x1a1210), 0);
      nose.position.set(0, -0.3, 1.4);
      g.add(nose);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.8, 4), flat(0xd9682a));
        ear.position.set(sx * 0.55, 0.95, -0.05);
        ear.rotation.z = -sx * 0.35;
        g.add(ear);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), flat(0x2a1a14));
        tip.position.set(sx * 0.7, 1.28, -0.05);
        tip.rotation.z = -sx * 0.35;
        g.add(tip);
        const cheek = ico(0.4, flat(0xf3eadc), 0);
        cheek.position.set(sx * 0.5, -0.45, 0.45);
        g.add(cheek);
      }
      eyes(g, 0.36, 0.12, 0.8, 0.1, false);
      scarf(g, 0x2f6f5a);
      break;
    }
    case 'owl': {
      const h = ico(1, flat(0x8a6a44));
      h.scale.set(1.05, 1, 0.92);
      g.add(h);
      for (const sx of [-1, 1]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10), flat(0xe8d6b4));
        disc.rotation.x = Math.PI / 2;
        disc.position.set(sx * 0.36, 0.08, 0.86);
        g.add(disc);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 4, 10), flat(0xf29a2e));
        ring.position.set(sx * 0.36, 0.08, 0.94);
        g.add(ring);
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 4), flat(0x6b4f30));
        tuft.position.set(sx * 0.6, 1.0, 0);
        tuft.rotation.z = -sx * 0.4;
        g.add(tuft);
      }
      eyes(g, 0.36, 0.08, 0.92, 0.12, false);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 4), flat(0xe0a33a));
      beak.rotation.x = Math.PI / 1.7;
      beak.position.set(0, -0.25, 1.0);
      g.add(beak);
      // kleine Brille
      const glass = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.6, roughness: 0.3 });
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), glass);
      br.position.set(0, 0.1, 1.02);
      g.add(br);
      scarf(g, 0x9e3b3b);
      break;
    }
    case 'bear': {
      const h = ico(1, flat(0x7a4b2a));
      g.add(h);
      for (const sx of [-1, 1]) {
        const ear = ico(0.32, flat(0x7a4b2a), 1);
        ear.position.set(sx * 0.68, 0.78, -0.05);
        g.add(ear);
        const inner = ico(0.18, flat(0xb58157), 0);
        inner.position.set(sx * 0.68, 0.78, 0.15);
        g.add(inner);
      }
      const muzzle = ico(0.48, flat(0xc89a6a), 1);
      muzzle.position.set(0, -0.32, 0.72);
      muzzle.scale.set(1.1, 0.8, 0.8);
      g.add(muzzle);
      const nose = ico(0.16, flat(0x1a1210), 0);
      nose.position.set(0, -0.16, 1.1);
      g.add(nose);
      eyes(g, 0.36, 0.2, 0.84, 0.1, false);
      scarf(g, 0xd9473a);
      break;
    }
    case 'moose': {
      const h = ico(0.9, flat(0x5a3b26));
      g.add(h);
      const muzzle = ico(0.55, flat(0x6b4a33), 1);
      muzzle.scale.set(0.9, 0.75, 1.3);
      muzzle.position.set(0, -0.42, 0.8);
      g.add(muzzle);
      for (const sx of [-1, 1]) {
        const nos = ico(0.08, flat(0x1a1210), 0);
        nos.position.set(sx * 0.18, -0.38, 1.48);
        g.add(nos);
        const ant = new THREE.Group();
        const palm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.55), flat(0xd9c49c));
        palm.position.x = 0.55;
        ant.add(palm);
        for (let k = 0; k < 4; k++) {
          const tine = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 4), flat(0xd9c49c));
          tine.position.set(0.25 + k * 0.28, 0.28, 0);
          ant.add(tine);
        }
        ant.position.set(sx * 0.5, 0.75, -0.1);
        ant.rotation.z = sx > 0 ? 0.35 : Math.PI - 0.35;
        g.add(ant);
        const ear = ico(0.2, flat(0x5a3b26), 0);
        ear.scale.set(1.6, 0.6, 0.6);
        ear.position.set(sx * 0.85, 0.35, -0.1);
        g.add(ear);
      }
      eyes(g, 0.4, 0.15, 0.72, 0.1, false);
      scarf(g, 0xe0a33a);
      break;
    }
    case 'wolf': {
      const h = ico(0.95, flat(0x6e7787));
      g.add(h);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1, 6), flat(0xb9c0cc));
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.3, 0.98);
      g.add(snout);
      const nose = ico(0.12, flat(0x15100e), 0);
      nose.position.set(0, -0.26, 1.48);
      g.add(nose);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.75, 4), flat(0x5a6372));
        ear.position.set(sx * 0.5, 0.98, -0.1);
        ear.rotation.z = -sx * 0.2;
        g.add(ear);
      }
      eyes(g, 0.36, 0.14, 0.8, 0.1, false);
      const eyeGlow = flat(0xf2c14e, 0.3);
      for (const sx of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 4, 8), eyeGlow);
        ring.position.set(sx * 0.36, 0.14, 0.86);
        g.add(ring);
      }
      scarf(g, 0x1d2440);
      break;
    }
    case 'yeti': {
      const fur = flat(0xf1f4f8, 0.95);
      const h = ico(1, fur, 0);
      g.add(h);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const tuft = ico(0.42, fur, 0);
        tuft.position.set(Math.cos(a) * 0.85, 0.35 + Math.sin(a * 2) * 0.2, Math.sin(a) * 0.6 - 0.1);
        g.add(tuft);
      }
      const face = ico(0.62, flat(0x8fb6d6), 1);
      face.position.set(0, -0.12, 0.55);
      face.scale.set(1.1, 0.95, 0.7);
      g.add(face);
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 5), flat(0xd9c49c));
        horn.position.set(sx * 0.62, 1.05, 0);
        horn.rotation.z = -sx * 0.5;
        g.add(horn);
      }
      eyes(g, 0.26, 0.02, 0.98, 0.1, false);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.05), flat(0x2a3a4a));
      mouth.position.set(0, -0.38, 0.98);
      g.add(mouth);
      scarf(g, 0xd9473a);
      break;
    }
    case 'guest':
    case 'guest2': {
      // eigene Figur des Spielers: Schneemann mit Mütze
      const snow = flat(0xf4f6f9, 0.9);
      const h = ico(0.95, snow, 1);
      g.add(h);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.55, 5), flat(0xf08a2c));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, -0.05, 1.15);
      g.add(nose);
      eyes(g, 0.3, 0.2, 0.86, 0.09, false);
      for (let i = 0; i < 5; i++) {
        const c = ico(0.06, flat(0x2a2a2a), 0);
        const a = -0.6 + i * 0.3;
        c.position.set(Math.sin(a) * 0.5, -0.42 - Math.cos(a * 1.4) * 0.08, 0.8);
        g.add(c);
      }
      beanie(g, a === 'guest' ? 0x2f7fd1 : 0x2f8f5a, 0.62);
      scarf(g, a === 'guest' ? 0xe0a33a : 0xd9473a);
      break;
    }
  }
  return g;
}

/** Alle Porträts rendern. Liefert Bilder als data-URL. */
export function renderAvatars(renderer: THREE.WebGLRenderer, animals: Animal[], size = 160): Record<string, string> {
  const out: Record<string, string> = {};
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 1.6));
  const key = new THREE.DirectionalLight(0xfff0dd, 2.2);
  key.position.set(2, 3, 4);
  scene.add(key);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(1.4, 0.7, 6.4);
  cam.lookAt(0, 0.1, 0);
  const pr = renderer.getPixelRatio();
  const px = Math.round(size * pr);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const prevColor = new THREE.Color();
  renderer.getClearColor(prevColor);
  const prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.enabled;
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true);
  const full = new THREE.Vector4();
  renderer.getViewport(full);
  for (const a of animals) {
    const head = buildHead(a);
    head.rotation.y = -0.18;
    scene.add(head);
    renderer.setViewport(0, 0, size, size);
    renderer.setScissor(0, 0, size, size);
    renderer.clear();
    renderer.render(scene, cam);
    ctx.clearRect(0, 0, size, size);
    const dom = renderer.domElement;
    ctx.drawImage(dom, 0, dom.height - px, px, px, 0, 0, size, size);
    out[a] = canvas.toDataURL('image/png');
    scene.remove(head);
  }
  renderer.setScissorTest(false);
  renderer.setViewport(full);
  renderer.setClearColor(prevColor, prevAlpha);
  renderer.shadowMap.enabled = prevShadow;
  return out;
}
