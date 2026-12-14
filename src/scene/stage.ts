// Renderer, Kamera und die Berghütte: Holzwände, Kamin mit Feuer, Fenster mit Schneefall, Tisch.
import * as THREE from 'three';
import { BOARD_W, BOARD_D } from './board.ts';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildLodge, type Lodge } from './lodge.ts';

export type View = 'menu' | 'game';


export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  /** Hochformat: Brett ist um 90° gedreht */
  portrait = false;
  view: View = 'menu';
  private lodge!: Lodge;
  /** Handy/Tablet: weniger Details, kleinere Schattenkarte */
  mobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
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
    this.maxPR = Math.min(window.devicePixelRatio || 1, 2);
    this.pr = this.maxPR;
    r.setPixelRatio(this.pr);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.06;
    r.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(r.domElement);
    this.renderer = r;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);
    this.scene.background = new THREE.Color(0x0d1220);
    this.scene.fog = new THREE.Fog(0x140d0a, 110, 260);
    // weiches Umgebungslicht für Glanz auf Lack, Metall und Glas
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    pm.dispose();
    this.lights();
    this.room();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.applyCam(true);
  }

  private lights() {
    const hemi = new THREE.HemisphereLight(0xffe6c8, 0x4a2a16, 0.45);
    this.scene.add(hemi);
    const lamp = new THREE.DirectionalLight(0xffe0b8, 2.0);
    lamp.position.set(6, 30, 14);
    lamp.castShadow = true;
    const sm = this.mobile ? 1024 : 2048;
    lamp.shadow.mapSize.set(sm, sm);
    const sc = lamp.shadow.camera;
    sc.left = -18;
    sc.right = 18;
    sc.top = 14;
    sc.bottom = -14;
    sc.near = 10;
    sc.far = 70;
    lamp.shadow.bias = -0.0005;
    lamp.shadow.normalBias = 0.03;
    lamp.shadow.radius = 3;
    this.scene.add(lamp);
    this.lamp = lamp;
    const moon = new THREE.DirectionalLight(0x8fb8ff, 0.5);
    moon.position.set(20, 20, -40);
    this.scene.add(moon);
  }

  private room() {
    this.lodge = buildLodge(this.scene, this.mobile);
    this.tableProps = this.lodge.tableProps;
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
    }
    // Deko nur im Menü (nach der Kamerafahrt ins Spiel ausblenden)
    if (this.camT >= 1) for (const o of this.tableProps) o.visible = this.view === 'menu';
    this.lodge.update(dt, this.time, this.camera);
    void this.lamp;
  }

  // automatische Auflösung: langsame Geräte rendern mit weniger Pixeln und bleiben flüssig
  private maxPR = 1;
  private pr = 1;
  private perf = { t: 0, n: 0, ms: 0, last: 0, calm: 0 };

  private adapt() {
    if ((window as unknown as { __fixedRes?: boolean }).__fixedRes) return;
    const now = performance.now();
    const f = this.perf;
    if (f.last) {
      const d = now - f.last;
      if (d < 1000) {
        f.ms += d;
        f.n++;
      }
    }
    f.last = now;
    if (f.ms < 1200 || f.n < 6) return;
    const avg = f.ms / f.n;
    f.ms = f.n = 0;
    let pr = this.pr;
    if (avg > 24 && pr > 0.6) {
      pr = Math.max(0.6, pr * (avg > 60 ? 0.65 : 0.8));
      f.calm = 0;
    } else if (avg < 13 && pr < this.maxPR && ++f.calm >= 3) {
      pr = Math.min(this.maxPR, pr * 1.15);
      f.calm = 0;
    }
    if (pr !== this.pr) {
      this.pr = pr;
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  render() {
    this.adapt();
    this.renderer.render(this.scene, this.camera);
  }
}
