// Eigene Backgammon-KI: Bewertung der Stellung (Augen, offene Steine, Blockaden, Anker, Heimfeld)
// plus optional ein Halbzug Vorausschau über alle 21 gegnerischen Würfe. Kein fremder Code.

import { type Pos, type Side, type Move, legalPlays, BAR, pips, borneOff } from './rules.ts';

/** Gewichte einer Spielweise */
export interface Style {
  /** Zufallsrauschen auf der Bewertung (0 = präzise) */
  noise: number;
  /** Anteil Züge, die einfach zufällig gewählt werden */
  random: number;
  /** 1 = einen Halbzug vorausdenken (stärkste Stufe) */
  ply: 0 | 1;
  /** Vorlieben: >1 = aggressiver (schlägt gern), <1 = vorsichtig */
  hitLove: number;
  /** Bereitschaft, Steine offen zu lassen (1 = normal) */
  blotFear: number;
}

export const LEVELS: Style[] = [
  { noise: 14, random: 0.35, ply: 0, hitLove: 1.6, blotFear: 0.2 },
  { noise: 9, random: 0.15, ply: 0, hitLove: 1.4, blotFear: 0.45 },
  { noise: 6, random: 0.06, ply: 0, hitLove: 1.2, blotFear: 0.7 },
  { noise: 3.5, random: 0.02, ply: 0, hitLove: 1.1, blotFear: 0.85 },
  { noise: 2, random: 0, ply: 0, hitLove: 1, blotFear: 1 },
  { noise: 1, random: 0, ply: 0, hitLove: 1, blotFear: 1 },
  { noise: 0.4, random: 0, ply: 1, hitLove: 1, blotFear: 1 },
  { noise: 0, random: 0, ply: 1, hitLove: 1, blotFear: 1 },
];

// Wert eines gemachten Punktes (2+ Steine) auf eigenem Feld i (0 = Zacke 1)
const POINT_VAL = [0.6, 1.4, 2.4, 3.6, 4.4, 4.0, 3.4, 1.6, 0.9, 0.5, 0.3, 0.3, 0.4, 0.2, 0.1, 0.1, 0.1, 0.1, 1.4, 1.6, 2.0, 2.4, 1.8, 1.0];

const ROLLS: [number, number, number][] = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push([a, b, a === b ? 1 : 2]);

/** Wie viele der 36 Würfe des Gegners treffen einen offenen Stein von s? */
export function shots(p: Pos, s: Side): number {
  const me = p.b[s];
  const op = p.b[s ^ 1];
  const blots: number[] = [];
  for (let i = 0; i < 24; i++) if (me[i] === 1) blots.push(i);
  if (!blots.length) return 0;
  // Gegnersteine in unseren Koordinaten (sie ziehen aufwärts); Bar = -1
  const src: number[] = [];
  if (op[BAR]) src.push(-1);
  for (let j = 0; j < 24; j++) if (op[j]) src.push(23 - j);
  const blocked = (k: number) => k >= 0 && k < 24 && me[k] >= 2;
  let n = 0;
  for (const [a, b, w] of ROLLS) {
    let hit = false;
    for (const k of src) {
      if (op[BAR] && k !== -1 && op[BAR] > (a === b ? 3 : 1)) break; // muss erst einsetzen
      for (const t of blots) {
        const d = t - k;
        if (d <= 0) continue;
        if (a === b) {
          let pos = k;
          for (let step = 1; step <= 4; step++) {
            pos += a;
            if (pos === t) { hit = true; break; }
            if (pos > t || blocked(pos)) break;
          }
        } else if (d === a || d === b) hit = true;
        else if (d === a + b && (!blocked(k + a) || !blocked(k + b))) hit = true;
        if (hit) break;
      }
      if (hit) break;
    }
    if (hit) n += w;
  }
  return n;
}

/** gibt es noch Kontakt (kann noch jemand geschlagen werden)? */
export function contact(p: Pos): boolean {
  let back0 = -1, back1 = -1;
  for (let i = 24; i >= 0; i--) if (p.b[0][i]) { back0 = i; break; }
  for (let i = 24; i >= 0; i--) if (p.b[1][i]) { back1 = i; break; }
  return back0 + back1 > 23;
}

/** Bewertung aus Sicht von s, nachdem s gezogen hat (der Gegner ist dran). Höher = besser für s. */
export function evaluate(p: Pos, s: Side, st: Style = LEVELS[7]): number {
  const me = p.b[s];
  const op = p.b[s ^ 1];
  const myOff = borneOff(p, s);
  if (myOff === 15) return 1000;
  const pipMe = pips(p, s);
  const pipOp = pips(p, (s ^ 1) as Side);
  let v = 0;

  if (!contact(p)) {
    // Rennen: wenig Augen, viele abgetragen, keine Lücken und Türme im Heimfeld
    v += (pipOp - pipMe) * 1.2 + myOff * 4;
    for (let i = 0; i < 6; i++) if (me[i] > 3) v -= (me[i] - 3) * 0.6;
    for (let i = 6; i < 24; i++) v -= me[i] * 1.5;
    return v;
  }

  v += (pipOp - pipMe) * 0.55 * st.hitLove;
  v += op[BAR] * 7 * st.hitLove - me[BAR] * 7;

  const behindAt: number[] = new Array(24).fill(0);
  // Gegnersteine auf unseren Feldern < i (sie müssen noch an i vorbei)
  let cnt = op[BAR];
  for (let i = 0; i < 24; i++) {
    behindAt[i] = cnt;
    cnt += op[23 - i];
  }

  // Punkte, Primes
  let run = 0, bestRun = 0, homePts = 0;
  for (let i = 0; i < 24; i++) {
    if (me[i] >= 2) {
      const f = behindAt[i] > 0 ? 1 : 0.25;
      v += POINT_VAL[i] * 1.6 * f;
      if (i < 6) homePts++;
      run++;
      if (run > bestRun && behindAt[i] > 0) bestRun = run;
    } else run = 0;
    if (me[i] > 3 && i < 18) v -= (me[i] - 3) * 0.7;
  }
  v += bestRun >= 3 ? bestRun * bestRun * 0.9 : 0;
  // Gegner auf der Bar gegen ein starkes Heimfeld
  if (op[BAR]) v += homePts * homePts * 0.5 * op[BAR];

  // Anker im gegnerischen Heimfeld (unsere Felder 18..23)
  let anchors = 0;
  for (let i = 18; i < 24; i++) if (me[i] >= 2) anchors++;
  if (anchors) v += 3 + (anchors - 1) * 0.8;
  // eingesperrte hintere Steine: vor ihnen eine Mauer aus Gegner-Punkten
  let wall = 0, wallBest = 0;
  for (let i = 17; i >= 6; i--) {
    if (op[23 - i] >= 2) { wall++; if (wall > wallBest) wallBest = wall; } else wall = 0;
  }
  let backMen = me[BAR];
  for (let i = 18; i < 24; i++) backMen += me[i];
  if (wallBest >= 3) v -= backMen * wallBest * 0.9;
  // hintere Steine kommen später schwer raus
  v -= backMen * 0.9;
  // Bausteine im Außenfeld helfen, neue Punkte zu machen
  for (let i = 6; i < 12; i++) if (me[i] === 1) v += 0.5;

  // offene Steine: Risiko = Trefferchance x Verlust
  const sh = shots(p, s);
  if (sh) {
    let worst = 0;
    for (let i = 0; i < 24; i++) if (me[i] === 1) {
      // Verlust = Weg zurück + Stärke des gegnerischen Heimfelds
      const loss = (24 - i) * 0.5 + 3;
      if (loss > worst) worst = loss;
    }
    let opHome = 0;
    for (let j = 0; j < 6; j++) if (op[j] >= 2) opHome++;
    v -= (sh / 36) * (worst + opHome * 2.2) * 1.4 * st.blotFear;
  }
  v += myOff * 1.5;
  return v;
}

function rand() {
  return Math.random();
}

/** Besten Zug wählen. Liefert die Einzelzüge in Reihenfolge. */
export function choosePlay(p: Pos, s: Side, d1: number, d2: number, level: number, r: () => number = rand): Move[] {
  const st = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level))];
  const plays = legalPlays(p, s, d1, d2);
  if (plays.length === 1) return plays[0].moves;
  if (st.random && r() < st.random) return plays[Math.floor(r() * plays.length)].moves;
  const scored = plays.map((pl) => ({ pl, v: evaluate(pl.pos, s, st) + (st.noise ? (r() - 0.5) * 2 * st.noise : 0) }));
  scored.sort((a, b) => b.v - a.v);
  if (st.ply === 0) return scored[0].pl.moves;
  // ein Halbzug: die besten Kandidaten gegen alle Würfe des Gegners prüfen
  const o = (s ^ 1) as Side;
  const cand = scored.slice(0, 5);
  let best = cand[0], bestV = -Infinity;
  for (const c of cand) {
    let sum = 0;
    for (const [a, b, w] of ROLLS) {
      const replies = legalPlays(c.pl.pos, o, a, b);
      let m = -Infinity;
      for (const rp of replies) {
        const e = evaluate(rp.pos, o);
        if (e > m) m = e;
      }
      sum -= m * w;
    }
    const val = sum / 36 + c.v * 0.15;
    if (val > bestV) { bestV = val; best = c; }
  }
  return best.pl.moves;
}

/** grobe Siegchance für die Anzeige (0..1) aus Sicht von s */
export function winChance(p: Pos, s: Side): number {
  const e = evaluate(p, s);
  return 1 / (1 + Math.exp(-e / 18));
}
