// Zwei Würfel mit Wurf-Animation: fliegen vom Spieler aufs Brett, hüpfen und landen auf der gewürfelten Zahl.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Side } from '../core/rules.ts';
import type { DiceTheme } from './themes.ts';
import { INK } from './board.ts';
import { pipTexture } from './textures.ts';

const PIP_TEX = pipTexture();

const S = 0.62;
// Tinten-Kontur (Rückseiten-Hülle, etwas größer als der Würfel)
const HULL = new RoundedBoxGeometry(S + 0.035, S + 0.035, S + 0.035, 4, 0.1);
const UPV = new THREE.Vector3(0, 1, 0);
// Augenzahl -> Seite (lokale Normale)
const FACE: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  2: new THREE.Vector3(1, 0, 0),
  3: new THREE.Vector3(0, 0, 1),
  4: new THREE.Vector3(0, 0, -1),
  5: new THREE.Vector3(-1, 0, 0),
  6: new THREE.Vector3(0, -1, 0),
};
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  5: [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

function pipGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let v = 1; v <= 6; v++) {
    const n = FACE[v];
    const u = Math.abs(n.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const w = new THREE.Vector3().crossVectors(n, u);
    for (const [a, b] of PIPS[v]) {
      // Auge als Fläche mit Mulden-Textur (Schatten/Licht täuschen die Vertiefung vor)
      const pr = v === 1 ? 0.082 : 0.058;
      const g = new THREE.CircleGeometry(pr, 20);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      g.applyQuaternion(q);
      const p = n.clone().multiplyScalar(S / 2 + 0.002).addScaledVector(u, a * 0.158).addScaledVector(w, b * 0.158);
      g.translate(p.x, p.y, p.z);
      parts.push(g);
    }
  }
  return mergeGeometries(parts)!;
}

interface Roll {
  from: THREE.Vector3;
  to: THREE.Vector3;
  q1: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  t: number;
  dur: number;
  bounced: number;
}

class Die {
  obj = new THREE.Group();
  body: THREE.Mesh;
  pips: THREE.Mesh;
  mat: THREE.MeshPhysicalMaterial;
  pipMat: THREE.MeshStandardMaterial;
  roll: Roll | null = null;
  used = 0;
  usedGoal = 0;
  baseColor = new THREE.Color();
  constructor(geo: THREE.BufferGeometry, pipGeo: THREE.BufferGeometry) {
    this.mat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.pipMat = new THREE.MeshStandardMaterial({ roughness: 0.6, map: PIP_TEX });
    this.body = new THREE.Mesh(geo, this.mat);
    this.body.castShadow = true;
    this.pips = new THREE.Mesh(pipGeo, this.pipMat);
    this.obj.add(this.body, this.pips, new THREE.Mesh(HULL, INK));
    this.obj.visible = false;
  }
}

export class Dice {
  group = new THREE.Group();
  private dice: Die[];
  onBounce: (() => void) | null = null;

  constructor() {
    const geo = new RoundedBoxGeometry(S, S, S, 5, 0.075);
    const pg = pipGeometry();
    this.dice = [new Die(geo, pg), new Die(geo, pg)];
    for (const d of this.dice) this.group.add(d.obj);
  }

  applyTheme(t: DiceTheme) {
    for (const d of this.dice) {
      d.baseColor.setHex(t.body);
      d.mat.color.setHex(t.body);
      d.mat.metalness = t.gem ? 0.2 : 0;
      d.mat.roughness = t.gem ? 0.15 : 0.35;
      d.mat.transparent = !!t.gem;
      d.mat.opacity = t.gem ? 0.88 : 1;
      d.pipMat.color.setHex(t.pip);
    }
  }

  private throwDie(d: Die, value: number, from: THREE.Vector3, to: THREE.Vector3, delay: number) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(UPV, (Math.random() - 0.5) * 0.9);
    const q1 = yaw.multiply(new THREE.Quaternion().setFromUnitVectors(FACE[value], UPV));
    d.roll = {
      from,
      to,
      q1,
      axis: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).normalize(),
      spin: Math.PI * (5 + Math.random() * 2),
      t: -delay,
      dur: 0.95 + Math.random() * 0.15,
      bounced: 0,
    };
    d.used = d.usedGoal = 0;
    d.obj.visible = true;
    d.obj.position.copy(from);
  }

  /** normaler Wurf von Spieler s. Liefert, wenn beide liegen. */
  roll(s: Side, a: number, b: number): Promise<void> {
    const sx = s === 0 ? 1 : -1;
    const sz = s === 0 ? 1 : -1;
    const fromA = new THREE.Vector3(sx * 4.6, 2.6, sz * 7.2);
    const fromB = new THREE.Vector3(sx * 5.4, 2.9, sz * 6.8);
    const toA = new THREE.Vector3(sx * (2.75 + Math.random() * 0.3), S / 2, (Math.random() - 0.5) * 0.4);
    const toB = new THREE.Vector3(sx * (4.1 + Math.random() * 0.3), S / 2, (Math.random() - 0.5) * 0.4);
    this.throwDie(this.dice[0], a, fromA, toA, 0);
    this.throwDie(this.dice[1], b, fromB, toB, 0.06);
    return new Promise((r) => setTimeout(r, 1150));
  }

  /** Eröffnung: jeder wirft einen Würfel auf seine Seite */
  rollOpening(a: number, b: number): Promise<void> {
    this.throwDie(this.dice[0], a, new THREE.Vector3(4.6, 2.6, 7.2), new THREE.Vector3(3.4, S / 2, 0), 0);
    this.throwDie(this.dice[1], b, new THREE.Vector3(-4.6, 2.6, -7.2), new THREE.Vector3(-3.4, S / 2, 0), 0.1);
    return new Promise((r) => setTimeout(r, 1250));
  }

  /** Würfel nach der Eröffnung zum Gewinner schieben (bleiben liegen) */
  gather(s: Side) {
    const sx = s === 0 ? 1 : -1;
    const targets = [new THREE.Vector3(sx * 2.85, S / 2, 0.1), new THREE.Vector3(sx * 4.15, S / 2, -0.1)];
    this.dice.forEach((d, i) => {
      d.roll = { from: d.obj.position.clone(), to: targets[i], q1: d.obj.quaternion.clone(), axis: UPV.clone(), spin: 0, t: 0, dur: 0.45, bounced: 9 };
    });
  }

  /** benutzte Würfel abdunkeln: Anteil 0..1 je Würfel */
  setUsed(a: number, b: number) {
    this.dice[0].usedGoal = a;
    this.dice[1].usedGoal = b;
  }

  hide() {
    for (const d of this.dice) {
      d.obj.visible = false;
      d.roll = null;
    }
  }

  get visible() {
    return this.dice[0].obj.visible;
  }

  update(dt: number) {
    for (const d of this.dice) {
      if (d.roll) {
        const r = d.roll;
        r.t += dt / r.dur;
        if (r.t < 0) continue;
        const t = Math.min(1, r.t);
        const e = 1 - Math.pow(1 - t, 3);
        d.obj.position.lerpVectors(r.from, r.to, e);
        if (r.bounced < 9) {
          // Hüpfer: drei kleiner werdende Bögen
          const h = Math.abs(Math.cos(t * Math.PI * 2.6)) * 2.2 * Math.pow(1 - t, 1.6);
          d.obj.position.y = r.to.y + h;
          const b = Math.floor(t * 2.6 + 0.5);
          if (b > r.bounced && t < 0.95) {
            r.bounced = b;
            this.onBounce?.();
          }
          const sp = new THREE.Quaternion().setFromAxisAngle(r.axis, r.spin * Math.pow(1 - e, 1.3));
          d.obj.quaternion.copy(r.q1).multiply(sp);
        }
        if (t >= 1) {
          d.obj.position.copy(r.to);
          d.obj.quaternion.copy(r.q1);
          d.roll = null;
        }
      }
      d.used += (d.usedGoal - d.used) * Math.min(1, dt * 8);
      d.mat.color.copy(d.baseColor).multiplyScalar(1 - d.used * 0.55);
      d.obj.scale.setScalar(1 - d.used * 0.12);
    }
  }
}
