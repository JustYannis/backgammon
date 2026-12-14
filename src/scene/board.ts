// Das Brett: Rahmen, Zacken, Steine, Markierungen und Auswahl per Zeiger.
// Koordinaten (lokal): x nach rechts, z zum Spieler, y nach oben. Spieler 0 sitzt unten,
// sein Heimfeld ist unten rechts, er trägt rechts unten ab. Spieler 1 trägt rechts oben ab.
import * as THREE from 'three';
import { type Pos, type Side, type Move, BAR, OFF } from '../core/rules.ts';
import type { BoardTheme, CheckerTheme } from './themes.ts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { woodSet, feltSet } from './textures.ts';

/** Tinten-Kontur wie in der UI: dunkle Rückseiten-Hülle, etwas größer als das Teil */
export const INK = new THREE.MeshBasicMaterial({ color: 0x2a160b, side: THREE.BackSide });

export const HALF_Z = 5.5;
export const POINT_LEN = 4.55;
export const TRAY_X = 7.45;
export const R = 0.44;
export const H = 0.17;
const X0 = -6.95, X1 = 8.55;
export const BOARD_W = X1 - X0;
export const BOARD_D = 11.9;
/** Ort eines Steins aus Sicht seines Spielers: 0..23 Felder, 24 Bar, 25 abgetragen */
export const LOC_OFF = 25;

export type Pick = { kind: 'point'; abs: number } | { kind: 'bar' } | { kind: 'off' };

/** x-Mitte der Zacke mit absoluter Nummer a (0..23 aus Sicht von Spieler 0) */
export function colX(a: number): number {
  if (a <= 5) return 6 - a;
  if (a <= 11) return -(a - 5);
  if (a <= 17) return -(18 - a);
  return a - 17;
}

export function absOf(s: Side, loc: number) {
  return s === 0 ? loc : 23 - loc;
}

export function locOf(s: Side, abs: number) {
  return s === 0 ? abs : 23 - abs;
}

interface Tween {
  from: THREE.Vector3;
  to: THREE.Vector3;
  q0: THREE.Quaternion;
  q1: THREE.Quaternion;
  t: number;
  dur: number;
  arc: number;
  done?: () => void;
}

class Checker {
  obj = new THREE.Group();
  tw: Tween | null = null;
  base = new THREE.Vector3();
  lift = 0;
  liftGoal = 0;
  constructor(public side: Side, geo: THREE.BufferGeometry, ring: THREE.BufferGeometry, mat: THREE.Material, ringMat: THREE.Material, hull: THREE.BufferGeometry) {
    const body = new THREE.Mesh(geo, mat);
    body.castShadow = true;
    body.receiveShadow = true;
    this.obj.add(new THREE.Mesh(hull, INK));
    const r = new THREE.Mesh(ring, ringMat);
    r.position.y = H / 2 + 0.002;
    r.rotation.x = -Math.PI / 2;
    this.obj.add(body, r);
  }
}

const UP = new THREE.Quaternion();
const STAND = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

export class Board {
  group = new THREE.Group();
  private matFrame: THREE.MeshPhysicalMaterial;
  private matFrameDark: THREE.MeshStandardMaterial;
  private matFelt: THREE.MeshStandardMaterial;
  private matTray: THREE.MeshStandardMaterial;
  private matA: THREE.MeshStandardMaterial;
  private matB: THREE.MeshStandardMaterial;
  private matBar: THREE.MeshPhysicalMaterial;
  private matEdge: THREE.MeshBasicMaterial;
  private chkMat: [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial];
  private ringMat: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private checkers: Checker[] = [];
  /** stacks[s][loc] */
  private stacks: Checker[][][] = [[], []];
  private srcRings: THREE.Mesh[] = [];
  private tgtMarks: THREE.Group[] = [];
  private trayGlow: [THREE.Mesh, THREE.Mesh];
  private glowMat: THREE.MeshBasicMaterial;
  private hintMat: THREE.MeshBasicMaterial;
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  private sel: { side: Side; loc: number } | null = null;
  private drag: { c: Checker; p: THREE.Vector3 } | null = null;
  /** wird gerufen, wenn ein Stein landet (für das Klacken) */
  onLand: ((kind: 'place' | 'hit' | 'off') => void) | null = null;
  private time = 0;

  constructor() {
    // lackiertes Holz mit Maserung und Relief
    const W = woodSet(11);
    const wood = W.map.clone(), woodN = W.normal.clone();
    wood.needsUpdate = woodN.needsUpdate = true;
    wood.repeat.set(1.6, 0.5);
    woodN.repeat.copy(wood.repeat);
    const nS = new THREE.Vector2(0.3, 0.3);
    this.matFrame = new THREE.MeshPhysicalMaterial({ map: wood, normalMap: woodN, normalScale: nS, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18 });
    this.matFrameDark = new THREE.MeshStandardMaterial({ map: wood, normalMap: woodN, normalScale: nS, roughness: 0.6 });
    this.matBar = new THREE.MeshPhysicalMaterial({ map: wood, normalMap: woodN, normalScale: nS, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18 });
    // gewebter Filz
    const F = feltSet(7, 256);
    const felt = F.map.clone(), feltN = F.normal.clone();
    felt.needsUpdate = feltN.needsUpdate = true;
    felt.repeat.set(3, 5);
    feltN.repeat.copy(felt.repeat);
    this.matFelt = new THREE.MeshStandardMaterial({ map: felt, normalMap: feltN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95 });
    this.matTray = new THREE.MeshStandardMaterial({ map: felt, normalMap: feltN, roughness: 0.95 });
    // Zacken: eingelegt, mit leichter Stoffstruktur
    const pf = F.map.clone();
    pf.needsUpdate = true;
    this.matA = new THREE.MeshStandardMaterial({ map: pf, normalMap: feltN, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.75 });
    this.matB = new THREE.MeshStandardMaterial({ map: pf, normalMap: feltN, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.75 });
    this.matEdge = new THREE.MeshBasicMaterial({ color: 0x1d3a2a });
    const chk = () => new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0 });
    this.chkMat = [chk(), chk()];
    this.ringMat = [new THREE.MeshStandardMaterial({ roughness: 0.35 }), new THREE.MeshStandardMaterial({ roughness: 0.35 })];
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, depthWrite: false });
    this.hintMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.5, depthWrite: false });
    this.group.position.x = -(X0 + X1) / 2;
    this.build();

    // Steine
    // gedrechseltes Profil: gerundete Kanten, Rille in der Flanke, erhöhter Rand und Rille oben
    const h2 = H / 2;
    const prof = [
      [0, -h2], [R - 0.05, -h2], [R - 0.015, -h2 + 0.012], [R, -h2 + 0.045],
      [R, -0.022], [R - 0.012, -0.008], [R - 0.012, 0.008], [R, 0.022],
      [R, h2 - 0.045], [R - 0.012, h2 - 0.01], [R - 0.035, h2], [R - 0.055, h2 - 0.003],
      [R * 0.86, h2 - 0.016], [R * 0.8, h2 - 0.016], [R * 0.76, h2 - 0.002], [R * 0.74, h2], [0, h2],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const geo = new THREE.LatheGeometry(prof, 40);
    const hull = new THREE.CylinderGeometry(R + 0.018, R + 0.018, H + 0.026, 32, 1);
    const ring = new THREE.RingGeometry(R * 0.5, R * 0.7, 40);
    for (let s = 0 as Side; s < 2; s = (s + 1) as Side) {
      for (let i = 0; i < 26; i++) this.stacks[s][i] = [];
      for (let i = 0; i < 15; i++) {
        const c = new Checker(s, geo, ring, this.chkMat[s], this.ringMat[s], hull);
        this.checkers.push(c);
        this.group.add(c.obj);
      }
    }

    // Markierungen
    const ringG = new THREE.TorusGeometry(R + 0.04, 0.06, 6, 28);
    for (let i = 0; i < 15; i++) {
      const m = new THREE.Mesh(ringG, this.glowMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 5;
      this.group.add(m);
      this.srcRings.push(m);
    }
    const discG = new THREE.CircleGeometry(R * 0.92, 28);
    const ringT = new THREE.RingGeometry(R * 0.78, R * 0.96, 28);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const d = new THREE.Mesh(discG, this.hintMat);
      d.rotation.x = -Math.PI / 2;
      const r = new THREE.Mesh(ringT, this.glowMat);
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.003;
      g.add(d, r);
      g.visible = false;
      g.renderOrder = 6;
      this.group.add(g);
      this.tgtMarks.push(g);
    }
    const tg = new THREE.PlaneGeometry(1.15, 5.2);
    const mk = (z: number) => {
      const m = new THREE.Mesh(tg, this.hintMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(TRAY_X, 0.03, z);
      m.visible = false;
      this.group.add(m);
      return m;
    };
    this.trayGlow = [mk(2.85), mk(-2.85)];
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, shadow = true, ink = 0) {
    const rad = Math.min(0.09, Math.min(w, h, d) * 0.35);
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rad), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.group.add(m);
    if (ink > 0) {
      const o = new THREE.Mesh(new RoundedBoxGeometry(w + ink * 2, h + ink * 2, d + ink * 2, 2, rad + ink), INK);
      o.position.copy(m.position);
      this.group.add(o);
    }
    return m;
  }

  private build() {
    const D = BOARD_D;
    // Unterbau
    this.box(BOARD_W, 0.36, D, (X0 + X1) / 2, -0.18, 0, this.matFrameDark, true, 0.012);
    // Filz links/rechts und Ablage
    const feltG = new THREE.PlaneGeometry(6, HALF_Z * 2);
    for (const x of [-3.5, 3.5]) {
      const f = new THREE.Mesh(feltG, this.matFelt);
      f.rotation.x = -Math.PI / 2;
      f.position.set(x, 0.001, 0);
      f.receiveShadow = true;
      this.group.add(f);
    }
    const tray = new THREE.Mesh(new THREE.PlaneGeometry(1.3, HALF_Z * 2), this.matTray);
    tray.rotation.x = -Math.PI / 2;
    tray.position.set(TRAY_X, 0.001, 0);
    tray.receiveShadow = true;
    this.group.add(tray);

    // Rahmen
    const rh = 0.42;
    this.box(BOARD_W, rh, 0.45, (X0 + X1) / 2, rh / 2, -(HALF_Z + 0.225), this.matFrame, true, 0.012);
    this.box(BOARD_W, rh, 0.45, (X0 + X1) / 2, rh / 2, HALF_Z + 0.225, this.matFrame, true, 0.012);
    this.box(0.45, rh, HALF_Z * 2, X0 + 0.225, rh / 2, 0, this.matFrame, true, 0.012);
    this.box(0.45, rh, HALF_Z * 2, X1 - 0.225, rh / 2, 0, this.matFrame, true, 0.012);
    this.box(0.3, rh * 0.85, HALF_Z * 2, 6.65, (rh * 0.85) / 2, 0, this.matFrame);
    this.box(1.3, 0.22, 0.24, TRAY_X, 0.11, 0, this.matFrame);
    // Bar mit Scharnieren
    this.box(1.0, 0.34, HALF_Z * 2, 0, 0.17, 0, this.matBar, true, 0.012);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 0.9, roughness: 0.25 });
    for (const z of [-3.6, 3.6]) {
      this.box(0.34, 0.06, 1.1, 0, 0.35, z, brass, false);
      for (const dz of [-0.35, 0, 0.35]) this.box(0.1, 0.08, 0.1, 0, 0.38, z + dz, brass, false);
    }
    // Messing-Ecken
    for (const x of [X0 + 0.2, X1 - 0.2]) for (const z of [-(HALF_Z + 0.25), HALF_Z + 0.25]) this.box(0.5, 0.06, 0.5, x, rh + 0.03, z, brass, false);
    // Verschluss vorne
    this.box(0.5, 0.18, 0.08, 0, 0.25, HALF_Z + 0.48, brass, false);

    // Zacken
    const tri = (mat: THREE.Material, odd: number, grow = 0, y = 0.004) => {
      const pos: number[] = [];
      for (let a = 0; a < 24; a++) {
        if (odd >= 0 && a % 2 !== odd) continue;
        const x = colX(a);
        const bottom = a <= 11;
        const zb = bottom ? HALF_Z - 0.02 : -HALF_Z + 0.02;
        const zt = bottom ? HALF_Z - POINT_LEN - grow * 2.2 : -HALF_Z + POINT_LEN + grow * 2.2;
        const w = 0.43 + grow;
        if (bottom) pos.push(x - w, y, zb, x + w, y, zb, x, y, zt);
        else pos.push(x + w, y, zb, x - w, y, zb, x, y, zt);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const uv: number[] = [];
      for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 0.35, pos[i + 2] * 0.35);
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      this.group.add(m);
    };
    tri(this.matEdge, -1, 0.05, 0.008);
    tri(this.matA, 0, 0, 0.016);
    tri(this.matB, 1, 0, 0.016);
  }

  applyTheme(bt: BoardTheme, ct: CheckerTheme) {
    this.matFrame.color.setHex(bt.frame);
    this.matFrameDark.color.setHex(bt.frameDark);
    this.matBar.color.setHex(bt.bar);
    this.matFelt.color.setHex(bt.felt);
    this.matTray.color.setHex(bt.felt).multiplyScalar(0.7);
    this.matA.color.setHex(bt.pointA);
    this.matB.color.setHex(bt.pointB);
    this.matEdge.color.setHex(bt.felt).multiplyScalar(0.45);
    const set = (i: 0 | 1, c: [number, number]) => {
      this.chkMat[i].color.setHex(c[0]);
      this.ringMat[i].color.setHex(c[1]);
      this.chkMat[i].metalness = ct.metal ?? 0;
      this.ringMat[i].metalness = ct.metal ?? 0;
    };
    set(0, ct.a);
    set(1, ct.b);
  }

  /** Platz Nummer n eines Steins von s an Ort loc */
  slot(s: Side, loc: number, n: number, out = new THREE.Vector3()): THREE.Vector3 {
    if (loc === LOC_OFF) {
      const z = HALF_Z - 0.16 - n * 0.205;
      return out.set(TRAY_X, R + 0.01, s === 0 ? z : -z);
    }
    const layer = Math.floor(n / 5);
    const k = n % 5;
    if (loc === BAR) {
      const z = 0.95 + k * 0.9 + layer * 0.45;
      return out.set(0, 0.34 + H / 2 + layer * H, s === 0 ? z : -z);
    }
    const a = absOf(s, loc);
    const bottom = a <= 11;
    const z = HALF_Z - R - 0.03 - k * 0.9 - layer * 0.45;
    return out.set(colX(a), H / 2 + layer * H, bottom ? z : -z);
  }

  /** Steine ohne Animation auf eine Stellung setzen */
  sync(p: Pos) {
    for (const s of [0, 1] as Side[]) for (let i = 0; i < 26; i++) this.stacks[s][i] = [];
    const pool: Checker[][] = [this.checkers.filter((c) => c.side === 0), this.checkers.filter((c) => c.side === 1)];
    for (const s of [0, 1] as Side[]) {
      let k = 0;
      for (let loc = 0; loc < 25; loc++) for (let n = 0; n < p.b[s][loc]; n++) this.stacks[s][loc].push(pool[s][k++]);
      while (k < 15) this.stacks[s][LOC_OFF].push(pool[s][k++]);
    }
    for (const s of [0, 1] as Side[])
      for (let loc = 0; loc < 26; loc++)
        this.stacks[s][loc].forEach((c, n) => {
          c.tw = null;
          this.slot(s, loc, n, c.base);
          c.obj.position.copy(c.base);
          c.obj.quaternion.copy(loc === LOC_OFF ? STAND : UP);
          c.lift = c.liftGoal = 0;
        });
    this.drag = null;
  }

  private send(c: Checker, s: Side, loc: number, arc: number, dur: number, done?: () => void) {
    const n = this.stacks[s][loc].length;
    this.stacks[s][loc].push(c);
    const to = this.slot(s, loc, n);
    c.base.copy(to);
    c.tw = {
      from: c.obj.position.clone(),
      to,
      q0: c.obj.quaternion.clone(),
      q1: loc === LOC_OFF ? STAND : UP,
      t: 0,
      dur,
      arc,
      done,
    };
  }

  /** einen Einzelzug animieren */
  move(s: Side, m: Move, hit: boolean, fast = false): Promise<void> {
    return new Promise((resolve) => {
      const from = m.from;
      const to = m.to === OFF ? LOC_OFF : m.to;
      const c = this.stacks[s][from].pop();
      if (!c) return resolve();
      c.liftGoal = 0;
      if (this.drag?.c === c) this.drag = null;
      const dist = c.obj.position.distanceTo(this.slot(s, to, this.stacks[s][to].length));
      const dur = (fast ? 0.18 : 0.26) + Math.min(0.32, dist * 0.03);
      const o = (s ^ 1) as Side;
      const victim = hit ? this.stacks[o][23 - m.to].pop() : undefined;
      this.send(c, s, to, 0.6 + Math.min(1.2, dist * 0.08), dur, () => {
        this.onLand?.(to === LOC_OFF ? 'off' : hit ? 'hit' : 'place');
        if (victim) {
          this.send(victim, o, BAR, 1.4, 0.42, () => this.onLand?.('place'));
          setTimeout(resolve, 260);
        } else resolve();
      });
    });
  }

  /** Lage der Steine einer Stelle neu ordnen (nach Rückgängig) */
  relayout() {
    for (const s of [0, 1] as Side[])
      for (let loc = 0; loc < 26; loc++)
        this.stacks[s][loc].forEach((c, n) => {
          const to = this.slot(s, loc, n);
          if (to.distanceToSquared(c.base) < 1e-6 && !c.tw) return;
          c.base.copy(to);
          c.tw = { from: c.obj.position.clone(), to, q0: c.obj.quaternion.clone(), q1: loc === LOC_OFF ? STAND : UP, t: 0, dur: 0.25, arc: 0.3 };
        });
  }

  /** leuchtende Ringe unter beweglichen Steinen */
  setSources(s: Side, locs: number[]) {
    this.srcRings.forEach((r) => (r.visible = false));
    locs.forEach((loc, i) => {
      const r = this.srcRings[i];
      if (!r) return;
      const st = this.stacks[s][loc];
      const top = st.length - 1;
      if (top < 0) return;
      const p = this.slot(s, loc, top);
      r.position.set(p.x, p.y + H / 2 + 0.012, p.z);
      r.visible = true;
    });
  }

  setSelected(s: Side, loc: number | null) {
    for (const c of this.checkers) c.liftGoal = 0;
    this.sel = loc === null ? null : { side: s, loc };
    if (loc !== null) {
      const st = this.stacks[s][loc];
      const c = st[st.length - 1];
      if (c) c.liftGoal = 0.35;
    }
  }

  setTargets(s: Side, locs: number[]) {
    this.tgtMarks.forEach((m) => (m.visible = false));
    this.trayGlow.forEach((m) => (m.visible = false));
    let i = 0;
    for (const loc of locs) {
      if (loc === LOC_OFF || loc === OFF) {
        this.trayGlow[s].visible = true;
        continue;
      }
      const m = this.tgtMarks[i++];
      if (!m) break;
      // auf einen einzelnen Gegnerstein: dort, wo er liegt
      const o = (s ^ 1) as Side;
      const blot = this.stacks[o][23 - loc].length === 1;
      const n = blot ? 0 : this.stacks[s][loc].length;
      const p = this.slot(s, loc, n);
      m.position.set(p.x, blot ? H + 0.01 : 0.03 + (n >= 5 ? Math.floor(n / 5) * H : 0), p.z);
      m.visible = true;
    }
  }

  clearMarks() {
    this.setSources(0, []);
    this.setTargets(0, []);
    this.setSelected(0, null);
  }

  /** Schnittpunkt Zeiger/Brett in lokalen Koordinaten */
  local(ray: THREE.Ray): THREE.Vector3 | null {
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const r = ray.clone().applyMatrix4(inv);
    const v = new THREE.Vector3();
    return r.intersectPlane(this.plane, v) ? v : null;
  }

  pick(ray: THREE.Ray): Pick | null {
    const v = this.local(ray);
    if (!v) return null;
    const { x, z } = v;
    if (Math.abs(z) > HALF_Z + 0.5) return null;
    if (x > 6.75 && x < 8.4) return { kind: 'off' };
    if (Math.abs(x) <= 0.5) return { kind: 'bar' };
    if (Math.abs(x) > 6.6) return null;
    const right = x > 0;
    const k = Math.min(5, Math.max(0, Math.floor(Math.abs(x) - 0.5)));
    const bottom = z > 0;
    let a: number;
    if (bottom) a = right ? 5 - k : 6 + k;
    else a = right ? 18 + k : 17 - k;
    return { kind: 'point', abs: a };
  }

  /** obersten Stein von loc an den Zeiger hängen (Ziehen) */
  startDrag(s: Side, loc: number) {
    const st = this.stacks[s][loc];
    const c = st[st.length - 1];
    if (!c) return;
    this.drag = { c, p: c.obj.position.clone() };
  }

  dragTo(ray: THREE.Ray) {
    if (!this.drag) return;
    const v = this.local(ray);
    if (v) this.drag.p.set(v.x, 0.75, v.z);
  }

  endDrag() {
    if (!this.drag) return;
    const c = this.drag.c;
    this.drag = null;
    c.tw = { from: c.obj.position.clone(), to: c.base.clone(), q0: c.obj.quaternion.clone(), q1: c.obj.quaternion.clone(), t: 0, dur: 0.2, arc: 0.1 };
  }

  get dragging() {
    return !!this.drag;
  }

  /** Welt-Position eines Ortes (für Effekte) */
  worldOf(s: Side, loc: number): THREE.Vector3 {
    const n = Math.max(0, this.stacks[s][loc].length - 1);
    return this.group.localToWorld(this.slot(s, loc, n));
  }

  update(dt: number) {
    this.time += dt;
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 5);
    this.glowMat.opacity = 0.45 + 0.45 * pulse;
    this.hintMat.opacity = 0.18 + 0.22 * pulse;
    for (const c of this.checkers) {
      if (this.drag?.c === c) {
        c.obj.position.lerp(this.drag.p, Math.min(1, dt * 22));
        continue;
      }
      if (c.tw) {
        const tw = c.tw;
        tw.t += dt / tw.dur;
        const t = Math.min(1, tw.t);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        c.obj.position.lerpVectors(tw.from, tw.to, e);
        c.obj.position.y += Math.sin(Math.PI * t) * tw.arc;
        c.obj.quaternion.slerpQuaternions(tw.q0, tw.q1, e);
        if (t >= 1) {
          c.tw = null;
          tw.done?.();
        }
        continue;
      }
      c.lift += (c.liftGoal - c.lift) * Math.min(1, dt * 14);
      c.obj.position.set(c.base.x, c.base.y + c.lift, c.base.z);
    }
    void this.sel;
  }
}
