import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, legalPlays, Turn, validatePlay, pips, borneOff, winValue, BAR, OFF, type Pos, clone, apply, validPos } from '../src/core/rules.ts';

function empty(): Pos {
  return { b: [new Array(25).fill(0), new Array(25).fill(0)] };
}

test('start position: 15 checkers, 167 pips each', () => {
  const p = initial();
  assert.equal(pips(p, 0), 167);
  assert.equal(pips(p, 1), 167);
  assert.equal(borneOff(p, 0), 0);
  assert.ok(validPos(p));
});

test('opening 3-1 has the classic "make the 5 point" play among options', () => {
  const p = initial();
  const plays = legalPlays(p, 0, 3, 1);
  // 8/5 6/5: Feld 7 (Zacke 8) -> 4 (Zacke 5), Feld 5 (Zacke 6) -> 4
  const ok = plays.some((pl) => pl.pos.b[0][4] === 2 && pl.pos.b[0][7] === 2 && pl.pos.b[0][5] === 4);
  assert.ok(ok);
  for (const pl of plays) assert.equal(pl.moves.length, 2);
});

test('opening 6-6 count of distinct positions is plausible and all use 4 dice', () => {
  const plays = legalPlays(initial(), 0, 6, 6);
  assert.ok(plays.length > 3);
  for (const pl of plays) assert.equal(pl.moves.length, 4);
});

test('blocked points cannot be landed on', () => {
  const p = empty();
  p.b[0][10] = 1;
  // Gegner hält Feld 23-4=19 (aus seiner Sicht), also unser Feld 4
  p.b[1][23 - 4] = 2;
  p.b[1][0] = 13;
  const t = new Turn(p, 0, 6, 6);
  // 10 -> 4 blockiert: kein Zug möglich
  assert.equal(t.needed, 0);
  assert.ok(t.done);
});

test('must enter from bar first', () => {
  const p = initial();
  p.b[0][5]--;
  p.b[0][BAR] = 1;
  const t = new Turn(p, 0, 3, 5);
  for (const m of t.options()) assert.equal(m.from, BAR);
});

test('entering is blocked by closed board → no move', () => {
  const p = empty();
  p.b[0][BAR] = 1;
  p.b[0][5] = 14;
  // Gegner schließt sein Heimfeld 0..5 -> unsere Felder 18..23
  for (let i = 0; i < 6; i++) p.b[1][i] = 2;
  p.b[1][10] = 3;
  const t = new Turn(p, 0, 4, 2);
  assert.equal(t.needed, 0);
});

test('hitting a blot sends it to the bar', () => {
  const p = empty();
  p.b[0][10] = 2;
  p.b[1][23 - 7] = 1; // Gegner-Blot auf unserem Feld 7
  p.b[1][0] = 14;
  const t = new Turn(p, 0, 3, 1);
  const hit = t.play({ from: 10, to: 7, die: 3 });
  assert.equal(hit, true);
  assert.equal(t.pos.b[1][BAR], 1);
  assert.equal(t.pos.b[1][23 - 7], 0);
});

test('bearing off: exact, higher die from highest point only', () => {
  const p = empty();
  p.b[0][3] = 1; // Zacke 4
  p.b[0][1] = 1; // Zacke 2
  p.b[0][0] = 13; // Zacke 1 (darf 13 sein im Test)
  p.b[1][20] = 15;
  const t = new Turn(p, 0, 6, 2);
  const opts = t.options();
  // 6: nur vom höchsten (Feld 3) abtragen
  assert.ok(opts.some((m) => m.from === 3 && m.to === OFF && m.die === 6));
  assert.ok(!opts.some((m) => m.from === 1 && m.to === OFF && m.die === 6));
  // 2: Feld 1 exakt abtragen
  assert.ok(opts.some((m) => m.from === 1 && m.to === OFF && m.die === 2));
});

test('no bearing off while a checker is outside home', () => {
  const p = empty();
  p.b[0][3] = 14;
  p.b[0][8] = 1;
  p.b[1][20] = 15;
  const t = new Turn(p, 0, 4, 4);
  const first = t.options();
  assert.ok(first.every((m) => m.from === 8 || m.to !== OFF));
});

test('must use both dice when possible', () => {
  // Stein auf Feld 8: 8-2=6, dann 6-6=0 geht. 8-6=2, dann 2-2=0 geht auch.
  const p = empty();
  p.b[0][8] = 1;
  p.b[0][12] = 14;
  p.b[1][0] = 15;
  const plays = legalPlays(p, 0, 6, 2);
  for (const pl of plays) assert.equal(pl.moves.length, 2);
});

test('only one die playable → must play the higher one', () => {
  // Stein auf Feld 13, Gegner blockiert 13-5-? so dass nur ein Würfel geht
  const p = empty();
  p.b[0][13] = 1;
  p.b[0][0] = 14;
  p.b[1][23 - 7] = 2; // blockiert 13-6=7
  p.b[1][23 - 11] = 2; // blockiert 13-2=11
  p.b[1][23 - 9] = 2; // blockiert 13-6 nach 2... (11 blockiert, egal)
  p.b[1][23 - 2] = 2; // blockiert 7-5 ...
  p.b[1][23 - 3] = 2;
  p.b[1][23 - 8] = 5; // 13-5=8 blockiert -> nur 6? 6 blockiert auch
  // Neu aufbauen: einfacher Fall
  const q = empty();
  q.b[0][7] = 1;
  q.b[0][0] = 14;
  // 6: 7->1 frei; 4: 7->3 frei; danach 1-4 <0 (kein Abtragen, nicht alle daheim? doch: alle daheim nach 7->1)
  // Gegner blockiert 1 nach 3 und 3 nach 1 nicht möglich: Feld 3-6 <0 -> abtragen erlaubt, also beide gehen.
  // Fall bauen, in dem nach jedem Würfel der andere blockiert ist:
  const r = empty();
  r.b[0][20] = 1;
  r.b[0][0] = 14;
  r.b[1][23 - 14] = 2; // 20-6 blockiert
  r.b[1][23 - 16] = 2; // 20-4 frei? nein: blockiert 16 -> nur 6? dann auch 6 blockiert
  // Ziel: 20-6=14 frei, 20-4=16 frei, 14-4=10 blockiert, 16-6=10 blockiert
  r.b[1][23 - 14] = 0;
  r.b[1][23 - 16] = 0;
  r.b[1][23 - 10] = 2;
  r.b[1][0] = 13;
  const t = new Turn(r, 0, 6, 4);
  assert.equal(t.needed, 1);
  const opts = t.options();
  assert.ok(opts.length > 0);
  assert.ok(opts.every((m) => m.die === 6));
  void p;
  void q;
});

test('Turn undo restores position', () => {
  const p = initial();
  const t = new Turn(p, 0, 5, 2);
  const o = t.options()[0];
  t.play(o);
  t.undo();
  assert.deepEqual(t.pos, p);
  assert.equal(t.rest.length, 2);
});

test('validatePlay accepts legal and rejects illegal plays', () => {
  const p = initial();
  const plays = legalPlays(p, 0, 4, 2);
  for (const pl of plays) assert.ok(validatePlay(p, 0, 4, 2, pl.moves));
  assert.equal(validatePlay(p, 0, 4, 2, [{ from: 5, to: 1, die: 4 }]), null); // nur ein Würfel
  assert.equal(validatePlay(p, 0, 4, 2, [{ from: 23, to: 17, die: 6 }, { from: 23, to: 21, die: 2 }]), null);
});

test('gammon and backgammon', () => {
  const p = empty();
  p.b[1][3] = 15;
  assert.equal(winValue(p, 0), 2);
  p.b[1][3] = 14;
  p.b[1][20] = 1;
  assert.equal(winValue(p, 0), 3);
  p.b[1][20] = 0; // einer abgetragen
  assert.equal(winValue(p, 0), 1);
});

test('random games always end and stay valid (fuzz)', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let g = 0; g < 200; g++) {
    let p = initial();
    let s: 0 | 1 = 0;
    let turns = 0;
    while (borneOff(p, 0) < 15 && borneOff(p, 1) < 15) {
      const d1 = 1 + Math.floor(rnd() * 6), d2 = 1 + Math.floor(rnd() * 6);
      const plays = legalPlays(p, s, d1, d2);
      const pl = plays[Math.floor(rnd() * plays.length)];
      // Turn-Klasse muss den gleichen Zug erlauben
      const t = new Turn(p, s, d1, d2);
      for (const m of pl.moves) assert.notEqual(t.play(m), null);
      assert.ok(t.done);
      assert.equal(t.used.length, pl.moves.length);
      p = pl.pos;
      assert.ok(validPos(p), 'valid after move');
      s = (s ^ 1) as 0 | 1;
      if (++turns > 3000) assert.fail('game did not end');
    }
  }
});

test('apply on clone does not touch original', () => {
  const p = initial();
  const q = clone(p);
  apply(q, 0, { from: 23, to: 20, die: 3 });
  assert.equal(p.b[0][23], 2);
});
