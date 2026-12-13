import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn, BAR, OFF, validPos, winner } from '../src/core/rules.ts';
import { LESSON, LESSON_STEPS } from '../src/lesson.ts';

test('lesson banner steps run 1..5 in order', () => {
  assert.equal(LESSON_STEPS, 5);
  const nums = LESSON.flatMap((t) => (t.step[0] === t.step[1] ? [t.step[0]] : t.step));
  assert.deepEqual(nums, [1, 2, 3, 4, 5]);
});

test('every lesson position is valid and has texts for each guide move', () => {
  for (const t of LESSON) {
    assert.ok(validPos(t.pos()), t.title[1]);
    assert.equal(t.guideText.length, t.guide.length, t.title[1]);
    // jedes Mal eine frische Stellung (das Spiel verändert sie)
    assert.notEqual(t.pos(), t.pos());
  }
});

test('guide moves are legal in order and every turn can be finished afterwards', () => {
  for (const t of LESSON) {
    const turn = new Turn(t.pos(), 0, t.dice[0], t.dice[1]);
    for (const m of t.guide) {
      assert.ok(turn.options().some((o) => o.from === m.from && o.to === m.to && o.die === m.die), `${t.title[1]}: ${m.from}->${m.to}`);
      assert.notEqual(turn.play(m), null);
    }
    while (!turn.done) {
      const o = turn.options();
      assert.ok(o.length > 0, `${t.title[1]}: stuck after the guide`);
      turn.play(o[0]);
    }
  }
});

test('roll + move turn: opening 3-1, first guided move 8-point to 5-point', () => {
  const t = LESSON[0];
  assert.deepEqual(t.dice, [3, 1]);
  assert.deepEqual(t.guide, [{ from: 7, to: 4, die: 3 }]);
});

test('hit turn: the guided move hits a blot', () => {
  const t = LESSON[1];
  const turn = new Turn(t.pos(), 0, t.dice[0], t.dice[1]);
  assert.equal(turn.play(t.guide[0]), true);
  assert.equal(turn.pos.b[1][BAR], 1);
});

test('bar turn: checker on the bar, the 6 is blocked, the 4 enters', () => {
  const t = LESSON[2];
  const p = t.pos();
  assert.equal(p.b[0][BAR], 1);
  const turn = new Turn(p, 0, t.dice[0], t.dice[1]);
  assert.ok(!turn.options().some((o) => o.from === BAR && o.die === 6));
  assert.deepEqual(t.guide, [{ from: BAR, to: 20, die: 4 }]);
});

test('bear-off turn: 6-6 takes the last three checkers off and wins', () => {
  const t = LESSON[3];
  assert.deepEqual(t.dice, [6, 6]);
  const turn = new Turn(t.pos(), 0, 6, 6);
  while (!turn.done) {
    const o = turn.options();
    assert.ok(o.every((m) => m.to === OFF));
    turn.play(o[0]);
  }
  assert.equal(winner(turn.pos), 0);
});
