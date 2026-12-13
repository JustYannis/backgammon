// Renderer, Kamera und die Berghütte: Holzwände, Kamin mit Feuer, Fenster mit Schneefall, Tisch.
import * as THREE from 'three';
import { BOARD_W, BOARD_D } from './board.ts';
import { woodTexture, skyTexture, dotTexture } from './textures.ts';

export type View = 'menu' | 'game';

const TABLE_Y = -0.36;
const FLOOR_Y = -24;

function rnd(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  /** Hochformat: Brett ist um 90° gedreht */
  portrait = false;
  view: View = 'menu';
  private fireLight!: THREE.PointLight;
  private flames: THREE.Mesh[] = [];
  private snow!: THREE.Points;
  private snowVel: Float32Array = new Float32Array(0);
  private camFrom = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40 };
  private camTo = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40 };
  private camT = 1;
  private time = 0;
  private lamp!: THREE.DirectionalLight;
  /** Platz für Bedienelemente (Anteil der Höhe oben/unten) */
  reserve = { top: 0.1, bottom: 0.12, side: 0.02 };
  onResize: (() => void) | null = null;
  /** Deko auf dem Tisch (Tasse, Laterne, Zapfen): nur im Menü, im Spiel ragt sie sonst in die Bildecken */
  private tableProps: THREE.Object3D[] = [];

  constructor(host: HTMLElement) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(r.domElement);
    this.renderer = r;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);
    this.scene.background = new THREE.Color(0x0d1220);
    this.scene.fog = new THREE.Fog(0x140d0a, 90, 220);
    this.lights();
    this.room();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.applyCam(true);
  }

  private lights() {
    const hemi = new THREE.HemisphereLight(0xffe6c8, 0x4a2a16, 0.95);
    this.scene.add(hemi);
    const lamp = new THREE.DirectionalLight(0xffe0b8, 2.1);
    lamp.position.set(6, 30, 14);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    const sc = lamp.shadow.camera;
    sc.left = -12;
    sc.right = 12;
    sc.top = 10;
    sc.bottom = -10;
    sc.near = 10;
    sc.far = 60;
    lamp.shadow.bias = -0.0006;
    lamp.shadow.normalBias = 0.02;
    this.scene.add(lamp);
    this.lamp = lamp;
    const moon = new THREE.DirectionalLight(0x8fb8ff, 0.55);
    moon.position.set(20, 20, -40);
    this.scene.add(moon);
    const fire = new THREE.PointLight(0xff8a3a, 60, 0, 1.15);
    fire.position.set(-24, -6, -30);
    this.scene.add(fire);
    this.fireLight = fire;
  }

  private room() {
    const s = this.scene;
    const r = rnd(5);
    const wood = woodTexture(3);
    wood.repeat.set(6, 1);

    // Boden aus Dielen
    const floorMat = [0x5a3a26, 0x654330, 0x50331f].map((c) => new THREE.MeshStandardMaterial({ color: c, map: wood, roughness: 0.85 }));
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 140), floorMat[i % 3]);
      m.position.set(-45 + i * 6 + 3, FLOOR_Y - 0.5, -10);
      m.receiveShadow = true;
      s.add(m);
    }
    // Teppich
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x7a2730, roughness: 1, flatShading: true }));
    rug.position.set(0, FLOOR_Y + 0.15, 0);
    rug.rotation.y = Math.PI / 8;
    rug.receiveShadow = true;
    s.add(rug);
    const rug2 = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.34, 8), new THREE.MeshStandardMaterial({ color: 0xe6d3a8, roughness: 1, flatShading: true }));
    rug2.position.copy(rug.position);
    rug2.rotation.y = Math.PI / 8;
    s.add(rug2);
    const rug3 = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 0.38, 8), new THREE.MeshStandardMaterial({ color: 0x7a2730, roughness: 1, flatShading: true }));
    rug3.position.copy(rug.position);
    rug3.rotation.y = Math.PI / 8;
    rug3.receiveShadow = true;
    s.add(rug3);

    // Wände aus Rundhölzern
    const logMats = [0x7b4f2e, 0x86583a, 0x6e4529, 0x8f6240].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
    const logR = 2.1;
    const winX0 = 4, winX1 = 26, winY0 = -6, winY1 = 16;
    const log = (len: number, x: number, y: number, z: number, alongZ = false) => {
      const g = new THREE.CylinderGeometry(logR, logR, len, 7);
      const m = new THREE.Mesh(g, logMats[Math.floor(r() * logMats.length)]);
      m.rotation.z = Math.PI / 2;
      if (alongZ) m.rotation.set(Math.PI / 2, 0, 0);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      s.add(m);
    };
    for (let y = FLOOR_Y + logR, k = 0; y < 60; y += logR * 1.85, k++) {
      const z = -40;
      if (y + logR > winY0 && y - logR < winY1) {
        log(winX0 + 50, (-50 + winX0) / 2, y, z);
        log(50 - winX1, (winX1 + 50) / 2, y, z);
      } else log(100, 0, y, z);
      log(110, -46, y, -5 + (k % 2) * 0.5, true);
      log(110, 46, y, -5 + (k % 2) * 0.5, true);
    }

    // Fenster: Rahmen, Glas, Nacht draußen
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x4b2f1c, map: wood, roughness: 0.8 });
    const fb = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
      m.position.set(x, y, z);
      s.add(m);
    };
    const wx = (winX0 + winX1) / 2, wy = (winY0 + winY1) / 2, ww = winX1 - winX0, wh = winY1 - winY0;
    fb(ww + 3, 1.6, 3, wx, winY0 - 0.6, -39);
    fb(ww + 3, 1.6, 3, wx, winY1 + 0.6, -39);
    fb(1.6, wh + 2, 3, winX0 - 0.6, wy, -39);
    fb(1.6, wh + 2, 3, winX1 + 0.6, wy, -39);
    fb(0.8, wh, 1.2, wx, wy, -39.5);
    fb(ww, 0.8, 1.2, wx, wy + 2, -39.5);
    fb(ww + 5, 1, 4.5, wx, winY0 - 1.2, -37.5); // Fensterbank
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(140, 80), new THREE.MeshBasicMaterial({ map: skyTexture(), fog: false }));
    sky.position.set(wx, 10, -90);
    s.add(sky);
    const moon = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20), new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false }));
    moon.position.set(wx + 6, 18, -88);
    s.add(moon);
    const snowGround = new THREE.Mesh(new THREE.PlaneGeometry(160, 60), new THREE.MeshBasicMaterial({ color: 0xbfd2ec, fog: false }));
    snowGround.rotation.x = -Math.PI / 2;
    snowGround.position.set(wx, -10, -70);
    s.add(snowGround);
    const pineMat = new THREE.MeshBasicMaterial({ color: 0x1b3346, fog: false });
    const pineSnow = new THREE.MeshBasicMaterial({ color: 0xdbe8f7, fog: false });
    for (let i = 0; i < 14; i++) {
      const x = wx - 30 + i * 4.6 + r() * 2, z = -55 - r() * 25, h = 10 + r() * 10;
      const c = new THREE.Mesh(new THREE.ConeGeometry(h * 0.32, h, 6), pineMat);
      c.position.set(x, -10 + h / 2, z);
      s.add(c);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(h * 0.16, h * 0.35, 6), pineSnow);
      c2.position.set(x, -10 + h * 0.86, z);
      s.add(c2);
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.07, depthWrite: false }));
    glass.position.set(wx, wy, -39.2);
    s.add(glass);

    // Schneefall vor dem Fenster (draußen)
    const N = 420;
    const pos = new Float32Array(N * 3);
    this.snowVel = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = winX0 - 6 + Math.random() * (ww + 12);
      pos[i * 3 + 1] = -12 + Math.random() * 34;
      pos[i * 3 + 2] = -42 - Math.random() * 18;
      this.snowVel[i] = 2 + Math.random() * 3;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.55, map: dotTexture(), transparent: true, depthWrite: false, color: 0xffffff, fog: false }));
    s.add(this.snow);

    // Kamin aus Steinen (erhöhte Feuerstelle, damit das Feuer über dem Tisch zu sehen ist)
    const stoneMats = [0x8b8580, 0x9b948c, 0x7a746f, 0xa49c90].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
    const fx = -24, fz = -36;
    const HB = -13; // Boden der Feuerstelle
    let row = 0;
    for (let y = FLOOR_Y; y < 60; y += 3.1, row++) {
      const wide = y < 6 ? 28 : 17;
      for (let x = fx - wide / 2 + (row % 2) * 1.8; x < fx + wide / 2; x += 3.7) {
        const hole = y > HB - 1 && y < HB + 12 && Math.abs(x - fx) < 6.5;
        if (hole) continue;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(2.05, 0), stoneMats[Math.floor(r() * 4)]);
        st.scale.set(1.15, 0.78, 0.8);
        st.position.set(x + (r() - 0.5) * 0.4, y + 1.4, fz + r() * 0.5);
        st.rotation.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.4);
        st.receiveShadow = true;
        s.add(st);
      }
    }
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(32, 2, 6), frameMat);
    mantel.position.set(fx, HB + 14.2, fz + 2.5);
    s.add(mantel);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(13, 12, 4), new THREE.MeshBasicMaterial({ color: 0x140805 }));
    hearth.position.set(fx, HB + 6, fz - 1);
    s.add(hearth);
    const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(12, 9), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.35 }));
    glowBack.position.set(fx, HB + 4.5, fz + 1.05);
    s.add(glowBack);
    const hearthFloor = new THREE.Mesh(new THREE.BoxGeometry(17, 1.2, 7), stoneMats[2]);
    hearthFloor.position.set(fx, HB - 0.4, fz + 2.5);
    s.add(hearthFloor);
    // Holzscheite und Flammen
    const logMat = new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 1, flatShading: true });
    for (const [a, x] of [[0.4, -2], [-0.4, 2], [0, 0]] as [number, number][]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 8.5, 6), logMat);
      l.rotation.set(0, a, Math.PI / 2);
      l.position.set(fx + x * 0.5, HB + 1.1 + (x === 0 ? 1.3 : 0), fz + 2);
      s.add(l);
    }
    const flameMats = [0xff6a1f, 0xff9a2e, 0xffd25a].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92 }));
    for (let i = 0; i < 7; i++) {
      const h = 2.8 + r() * 3.2;
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.9 + r() * 0.7, h, 5), flameMats[i % 3]);
      f.position.set(fx - 3.4 + i * 1.12, HB + 2.2 + h / 2, fz + 2.2 + (i % 2) * 0.5);
      f.userData = { h, ph: r() * 10, sp: 6 + r() * 6 };
      s.add(f);
      this.flames.push(f);
    }
    // Deko auf dem Kaminsims
    const candle = new THREE.MeshStandardMaterial({ color: 0xf2e6cf, roughness: 0.7 });
    for (const dx of [-11, -8.5, 10]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.6 + (dx > 0 ? 1 : 0), 8), candle);
      c.position.set(fx + dx, HB + 16.5 + (dx > 0 ? 0.5 : 0), fz + 2.5);
      s.add(c);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 5), flameMats[2]);
      fl.position.set(fx + dx, HB + 18.3 + (dx > 0 ? 1 : 0), fz + 2.5);
      s.add(fl);
    }
    // gekreuzte Ski an der Wand
    const skiMat = new THREE.MeshStandardMaterial({ color: 0xb8432f, roughness: 0.6 });
    for (const a of [0.35, -0.35]) {
      const ski = new THREE.Mesh(new THREE.BoxGeometry(1.2, 26, 0.4), skiMat);
      ski.position.set(36, 12, -37.5);
      ski.rotation.z = a;
      s.add(ski);
    }

    // Sessel am Kamin
    const chairMat = new THREE.MeshStandardMaterial({ color: 0x2f4f4a, roughness: 0.9, flatShading: true });
    const chair = new THREE.Group();
    const cb = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), chairMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      chair.add(m);
    };
    cb(14, 5, 13, 0, 4, 0);
    cb(14, 14, 3, 0, 11, -5.5);
    cb(2.6, 8, 13, -6.6, 6.5, 0);
    cb(2.6, 8, 13, 6.6, 6.5, 0);
    chair.position.set(-36, FLOOR_Y, -14);
    chair.rotation.y = Math.PI / 3.4;
    s.add(chair);

    // Tisch
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x8a5a36, map: woodTexture(9), roughness: 0.7 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, 21), tableMat);
    top.position.set(0, TABLE_Y - 0.6, 0);
    top.receiveShadow = true;
    s.add(top);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.8, flatShading: true });
    for (const x of [-12.5, 12.5]) for (const z of [-8, 8]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.8, 23, 6), legMat);
      l.position.set(x, TABLE_Y - 12.6, z);
      s.add(l);
    }

    // Tassen, Laterne, Zapfen auf dem Tisch
    const mug = new THREE.Group();
    const mugMat = new THREE.MeshStandardMaterial({ color: 0xc8463c, roughness: 0.5, flatShading: true });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.75, 1.8, 10), mugMat);
    cup.castShadow = true;
    mug.add(cup);
    const cocoa = new THREE.Mesh(new THREE.CircleGeometry(0.72, 10), new THREE.MeshStandardMaterial({ color: 0x4a2a1a }));
    cocoa.rotation.x = -Math.PI / 2;
    cocoa.position.y = 0.75;
    mug.add(cocoa);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 5, 8), mugMat);
    handle.position.set(0.9, 0, 0);
    mug.add(handle);
    mug.position.set(-11.2, TABLE_Y + 0.9, -6.5);
    s.add(mug);
    this.tableProps.push(mug);
    const lantern = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.6, roughness: 0.4 });
    const lb = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 1.8), metal);
    lantern.add(lb);
    const lt = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.9, 4), metal);
    lt.position.y = 2.75;
    lt.rotation.y = Math.PI / 4;
    lantern.add(lt);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 1.4), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.85 }));
    glow.position.y = 1.25;
    lantern.add(glow);
    for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.5, 0.15), metal);
      bar.position.set(x, 1.25, z);
      lantern.add(bar);
    }
    lantern.position.set(11.6, TABLE_Y + 0.15, -6.8);
    s.add(lantern);
    this.tableProps.push(lantern);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1, flatShading: true });
    for (const [x, z, a] of [[-11.5, 6.8, 0.5], [-12.6, 5.9, 2.1], [12.2, 6.5, 1.2]]) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.5, 6), coneMat);
      c.rotation.set(Math.PI / 2, 0, a);
      c.position.set(x, TABLE_Y + 0.6, z);
      c.castShadow = true;
      s.add(c);
      this.tableProps.push(c);
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.portrait = h > w * 1.05;
    this.applyCam(true);
    this.onResize?.();
  }

  /** Kamera-Ziel für die Ansicht berechnen */
  private goal(view: View) {
    const cam = new THREE.PerspectiveCamera(40, this.camera.aspect, 0.5, 600);
    if (view === 'menu') {
      const a = this.camera.aspect;
      if (a < 0.8) {
        cam.fov = 60;
        cam.position.set(8, 13, 44);
        cam.lookAt(-2, 4, -10);
      } else {
        cam.fov = 44;
        cam.position.set(10, 11, 36);
        cam.lookAt(-4, 2, -8);
      }
      cam.updateMatrixWorld();
      return { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    }
    // Spiel: Brett von schräg oben, passend eingepasst
    cam.fov = 32;
    const pitch = this.portrait ? 1.2 : 1.08; // Neigung (rad über der Waagerechten)
    const dir = this.portrait ? new THREE.Vector3(Math.cos(pitch), Math.sin(pitch), 0) : new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    cam.up.set(this.portrait ? -1 : 0, this.portrait ? 0 : 1, 0);
    const target = new THREE.Vector3(0, 0, 0);
    const corners: THREE.Vector3[] = [];
    const hw = BOARD_W / 2 + 0.25, hd = BOARD_D / 2 + 0.25;
    for (const x of [-hw, hw]) for (const z of [-hd, hd]) for (const y of [0, 0.5]) corners.push(new THREE.Vector3(x, y, z));
    const { top, bottom, side } = this.reserve;
    const fits = (d: number) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      let minY = 1, maxY = -1, minX = 1, maxX = -1;
      for (const c of corners) {
        const p = c.clone().project(cam);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
      }
      return { ok: maxY <= 1 - top * 2 && minY >= -1 + bottom * 2 && maxX <= 1 - side * 2 && minX >= -1 + side * 2, minY, maxY };
    };
    let lo = 8, hi = 120;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid).ok) hi = mid;
      else lo = mid;
    }
    // senkrecht zentrieren zwischen den Reserven
    const f = fits(hi);
    const want = (top - bottom);
    const shift = ((f.maxY + f.minY) / 2 + want) * 0.5;
    const vy = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * hi;
    const upW = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    cam.position.addScaledVector(upW, shift * vy * 2 * 0.5);
    cam.updateMatrixWorld();
    return { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
  }

  setView(v: View, instant = false) {
    this.view = v;
    if (v === 'menu' || instant) this.tableProps.forEach((o) => (o.visible = v === 'menu'));
    this.camFrom = { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov };
    this.camTo = this.goal(v);
    this.camT = instant ? 1 : 0;
    if (instant) this.applyCam(false);
  }

  private applyCam(recompute: boolean) {
    if (recompute) this.camTo = this.goal(this.view);
    if (this.camT >= 1 || recompute) {
      this.camera.position.copy(this.camTo.p);
      this.camera.quaternion.copy(this.camTo.q);
      this.camera.fov = this.camTo.fov;
      this.camT = 1;
    }
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    this.time += dt;
    if (this.camT < 1) {
      this.camT = Math.min(1, this.camT + dt / 1.3);
      const t = this.camT;
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.camFrom.p, this.camTo.p, e);
      this.camera.quaternion.slerpQuaternions(this.camFrom.q, this.camTo.q, e);
      this.camera.fov = this.camFrom.fov + (this.camTo.fov - this.camFrom.fov) * e;
      this.camera.updateProjectionMatrix();
      if (this.camT >= 1) this.tableProps.forEach((o) => (o.visible = this.view === 'menu'));
    }
    // Feuer
    const t = this.time;
    this.fireLight.intensity = 60 * (0.82 + 0.1 * Math.sin(t * 11) + 0.08 * Math.sin(t * 23.7));
    for (const f of this.flames) {
      const u = f.userData as { h: number; ph: number; sp: number };
      const k = 0.75 + 0.25 * Math.sin(t * u.sp + u.ph) + 0.1 * Math.sin(t * u.sp * 2.3);
      f.scale.set(1 - (k - 1) * 0.3, k, 1 - (k - 1) * 0.3);
      f.rotation.y = t * 0.5 + u.ph;
    }
    // Schnee
    const p = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    const arr = p.array as Float32Array;
    for (let i = 0; i < this.snowVel.length; i++) {
      arr[i * 3 + 1] -= this.snowVel[i] * dt;
      arr[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.6;
      if (arr[i * 3 + 1] < -12) arr[i * 3 + 1] = 22;
    }
    p.needsUpdate = true;
    void this.lamp;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
