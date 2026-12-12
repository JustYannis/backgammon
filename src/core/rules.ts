// Backgammon-Regeln ohne DOM: läuft im Spiel und auf dem Online-Server (gleicher Code = gleiche Regeln).
//
// Stellung: b[s][i] = Steine von Spieler s auf seinem EIGENEN Feld i.
//   i = 0..23  -> Zacke 1..24 aus Sicht von s (0..5 = Heimfeld, er zieht von 23 Richtung 0)
//   i = 24     -> Bar (geschlagene Steine)
// Abgetragene Steine = 15 - Summe. Zacke i von s liegt für den Gegner auf 23 - i.

export type Side = 0 | 1;
export const BAR = 24;
/** Ziel "abgetragen" */
export const OFF = -1;
export const CHECKERS = 15;

export interface Pos {
  b: [number[], number[]];
}

export interface Move {
  /** 0..23 oder BAR, aus Sicht des Ziehenden */
  from: number;
  /** 0..23 oder OFF */
  to: number;
  die: number;
}

export function initial(): Pos {
  const one = () => {
    const a = new Array(25).fill(0);
    a[23] = 2;
    a[12] = 5;
    a[7] = 3;
    a[5] = 5;
    return a;
  };
  return { b: [one(), one()] };
}

export function clone(p: Pos): Pos {
  return { b: [p.b[0].slice(), p.b[1].slice()] };
}

export function key(p: Pos): string {
  return p.b[0].join(',') + '|' + p.b[1].join(',');
}

export function borneOff(p: Pos, s: Side): number {
  let n = 0;
  for (const c of p.b[s]) n += c;
  return CHECKERS - n;
}

/** Augen bis zum Ende (Bar zählt 25) */
export function pips(p: Pos, s: Side): number {
  let n = 0;
  const a = p.b[s];
  for (let i = 0; i < 25; i++) n += a[i] * (i + 1);
  return n;
}

export function allHome(p: Pos, s: Side): boolean {
  const a = p.b[s];
  for (let i = 6; i < 25; i++) if (a[i]) return false;
  return true;
}

/** Zielfeld für einen Stein von "from" mit Würfel d, oder null wenn nicht erlaubt */
export function target(p: Pos, s: Side, from: number, d: number): number | null {
  const me = p.b[s];
  if (me[from] <= 0) return null;
  if (from !== BAR && me[BAR] > 0) return null; // erst von der Bar einsetzen
  const t = from - d;
  if (t >= 0) {
    // Gegner hat dort 2+ Steine: blockiert
    return p.b[s ^ 1][23 - t] >= 2 ? null : t;
  }
  // abtragen
  if (from === BAR || !allHome(p, s)) return null;
  if (t === -1) return OFF;
  // höherer Wurf: nur vom höchsten besetzten Feld
  for (let i = from + 1; i < 6; i++) if (me[i]) return null;
  return OFF;
}

/** Zug ausführen (verändert p). Liefert true, wenn ein Stein geschlagen wurde. */
export function apply(p: Pos, s: Side, m: Move): boolean {
  const me = p.b[s];
  const op = p.b[s ^ 1];
  me[m.from]--;
  if (m.to === OFF) return false;
  me[m.to]++;
  const oi = 23 - m.to;
  if (op[oi] === 1) {
    op[oi] = 0;
    op[BAR]++;
    return true;
  }
  return false;
}

/** Würde dieser Zug schlagen? */
export function hits(p: Pos, s: Side, m: Move): boolean {
  return m.to !== OFF && p.b[s ^ 1][23 - m.to] === 1;
}

export function singleMoves(p: Pos, s: Side, d: number): Move[] {
  const out: Move[] = [];
  const me = p.b[s];
  if (me[BAR] > 0) {
    const t = target(p, s, BAR, d);
    if (t !== null) out.push({ from: BAR, to: t, die: d });
    return out;
  }
  for (let i = 23; i >= 0; i--) {
    if (!me[i]) continue;
    const t = target(p, s, i, d);
    if (t !== null) out.push({ from: i, to: t, die: d });
  }
  return out;
}

export function diceList(d1: number, d2: number): number[] {
  return d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
}

export interface Play {
  moves: Move[];
  pos: Pos;
}

/**
 * Alle erlaubten vollständigen Züge für einen Wurf, je Endstellung nur einmal.
 * Regeln: so viele Würfel wie möglich nutzen; geht nur einer, dann der höhere (wenn möglich).
 */
export function legalPlays(p: Pos, s: Side, d1: number, d2: number): Play[] {
  const dice = diceList(d1, d2);
  const seen = new Map<string, Play>();
  let best = 0;
  const doubles = d1 === d2;

  const rec = (pos: Pos, rest: number[], seq: Move[], lastFrom: number) => {
    let any = false;
    const tried: number[] = [];
    for (let k = 0; k < rest.length; k++) {
      const d = rest[k];
      if (tried.includes(d)) continue;
      tried.push(d);
      const nextRest = rest.slice(0, k).concat(rest.slice(k + 1));
      for (const m of singleMoves(pos, s, d)) {
        // bei Pasch ist die Reihenfolge egal: nur absteigend nach Startfeld (spart sehr viel)
        if (doubles && m.from > lastFrom) continue;
        any = true;
        const np = clone(pos);
        apply(np, s, m);
        rec(np, nextRest, seq.concat(m), m.from);
      }
    }
    if (!any) {
      if (seq.length < best) return;
      if (seq.length > best) {
        best = seq.length;
        seen.clear();
      }
      // bei nur einem Zug den Würfel mit merken (sonst geht die Höherer-Würfel-Regel verloren)
      const k = key(pos) + (seq.length === 1 ? '#' + seq[0].die : '');
      if (!seen.has(k)) seen.set(k, { moves: seq, pos });
    }
  };
  rec(p, dice, [], BAR);

  let plays = [...seen.values()];
  if (best === 1 && !doubles) {
    const hi = Math.max(d1, d2);
    const withHi = plays.filter((pl) => pl.moves[0].die === hi);
    if (withHi.length) plays = withHi;
  }
  if (!plays.length) plays = [{ moves: [], pos: clone(p) }];
  return plays;
}

/** Wie viele Würfel aus "rest" lassen sich höchstens noch nutzen (bricht ab, sobald "want" erreicht ist) */
function maxUse(p: Pos, s: Side, rest: number[], want: number): number {
  if (want <= 0 || !rest.length) return 0;
  let best = 0;
  const tried: number[] = [];
  for (let k = 0; k < rest.length; k++) {
    const d = rest[k];
    if (tried.includes(d)) continue;
    tried.push(d);
    const nr = rest.slice(0, k).concat(rest.slice(k + 1));
    for (const m of singleMoves(p, s, d)) {
      const np = clone(p);
      apply(np, s, m);
      const n = 1 + maxUse(np, s, nr, want - 1);
      if (n > best) best = n;
      if (best >= want) return best;
    }
  }
  return best;
}

/**
 * Ein Zug Schritt für Schritt (für das Spiel: Stein für Stein ziehen, rückgängig machen).
 */
export class Turn {
  readonly start: Pos;
  readonly side: Side;
  readonly d1: number;
  readonly d2: number;
  /** so viele Einzelzüge sind Pflicht */
  readonly needed: number;
  /** geht nur ein Würfel: dieser muss es sein (0 = egal) */
  private readonly force: number;
  pos: Pos;
  used: Move[] = [];
  rest: number[];

  constructor(pos: Pos, side: Side, d1: number, d2: number) {
    this.start = clone(pos);
    this.side = side;
    this.d1 = d1;
    this.d2 = d2;
    this.pos = clone(pos);
    this.rest = diceList(d1, d2);
    this.needed = maxUse(this.pos, side, this.rest, this.rest.length);
    this.force = 0;
    if (this.needed === 1 && d1 !== d2) {
      const hi = Math.max(d1, d2);
      if (singleMoves(this.pos, side, hi).length) this.force = hi;
    }
  }

  get done() {
    return this.used.length >= this.needed;
  }

  /** Kopie mit gleichem Stand (zum Ausprobieren von Zugketten) */
  clone(): Turn {
    const t = Object.create(Turn.prototype) as Turn;
    Object.assign(t, this);
    t.pos = clone(this.pos);
    t.used = this.used.slice();
    t.rest = this.rest.slice();
    return t;
  }

  /** Würfel, die noch nicht benutzt sind */
  get remaining() {
    return this.rest.slice();
  }

  /** erlaubte nächste Einzelzüge */
  options(): Move[] {
    if (this.done) return [];
    const left = this.needed - this.used.length;
    const out: Move[] = [];
    const tried: number[] = [];
    for (let k = 0; k < this.rest.length; k++) {
      const d = this.rest[k];
      if (tried.includes(d)) continue;
      tried.push(d);
      if (this.force && d !== this.force) continue;
      const nr = this.rest.slice(0, k).concat(this.rest.slice(k + 1));
      for (const m of singleMoves(this.pos, this.side, d)) {
        if (left > 1) {
          const np = clone(this.pos);
          apply(np, this.side, m);
          if (maxUse(np, this.side, nr, left - 1) < left - 1) continue;
        }
        out.push(m);
      }
    }
    return out;
  }

  /** Einzelzug ausführen, wenn erlaubt. Liefert ob geschlagen wurde, oder null wenn nicht erlaubt. */
  play(m: Move): boolean | null {
    const ok = this.options().find((o) => o.from === m.from && o.to === m.to && o.die === m.die);
    if (!ok) return null;
    const hit = apply(this.pos, this.side, ok);
    this.used.push(ok);
    this.rest.splice(this.rest.indexOf(ok.die), 1);
    return hit;
  }

  undo(): Move | null {
    const m = this.used.pop();
    if (!m) return null;
    this.pos = clone(this.start);
    this.rest = diceList(this.d1, this.d2);
    const again = this.used;
    this.used = [];
    for (const u of again) {
      apply(this.pos, this.side, u);
      this.used.push(u);
      this.rest.splice(this.rest.indexOf(u.die), 1);
    }
    return m;
  }
}

/** Prüft einen kompletten Zug (Server). Liefert die neue Stellung oder null. */
export function validatePlay(p: Pos, s: Side, d1: number, d2: number, moves: Move[]): Pos | null {
  if (!Array.isArray(moves) || moves.length > 4) return null;
  const t = new Turn(p, s, d1, d2);
  for (const m of moves) {
    if (!m || typeof m.from !== 'number' || typeof m.to !== 'number' || typeof m.die !== 'number') return null;
    if (t.play(m) === null) return null;
  }
  return t.done ? t.pos : null;
}

export function winner(p: Pos): Side | null {
  if (borneOff(p, 0) === CHECKERS) return 0;
  if (borneOff(p, 1) === CHECKERS) return 1;
  return null;
}

/** 1 = normal, 2 = Gammon (Verlierer hat keinen Stein abgetragen), 3 = Backgammon (zusätzlich Stein auf Bar oder im Heimfeld des Siegers) */
export function winValue(p: Pos, w: Side): 1 | 2 | 3 {
  const l = (w ^ 1) as Side;
  if (borneOff(p, l) > 0) return 1;
  const a = p.b[l];
  for (let i = 18; i < 25; i++) if (a[i]) return 3;
  return 2;
}

/** Feld i aus Sicht von s auf dem Brett (0..23 aus Sicht von Spieler 0) */
export function absPoint(s: Side, i: number): number {
  return s === 0 ? i : 23 - i;
}

/** Eröffnungswurf: jeder einen Würfel, bei Gleichstand nochmal. Liefert [Würfel Spieler 0, Würfel Spieler 1]. */
export function openingRoll(rand: () => number): [number, number] {
  for (;;) {
    const a = 1 + Math.floor(rand() * 6);
    const b = 1 + Math.floor(rand() * 6);
    if (a !== b) return [a, b];
  }
}

export function validPos(p: unknown): p is Pos {
  const q = p as Pos;
  if (!q || !Array.isArray(q.b) || q.b.length !== 2) return false;
  for (const a of q.b) {
    if (!Array.isArray(a) || a.length !== 25) return false;
    let n = 0;
    for (const c of a) {
      if (!Number.isInteger(c) || c < 0 || c > CHECKERS) return false;
      n += c;
    }
    if (n > CHECKERS) return false;
  }
  for (let i = 0; i < 24; i++) if (q.b[0][i] && q.b[1][23 - i]) return false;
  return true;
}
