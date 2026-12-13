# Backgammon Tutorial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A skippable 5-step lesson on first start, then a choice window (online / vs Pip / friend / menu).

**Architecture:** The lesson script (positions, fixed dice, guided moves, texts) is pure data in
`src/lesson.ts`, tested with node's test runner against the rules engine. `Game` runs it in mode
`'ai'` with Pip seated and a `lesson` state that overrides rolling, selectable checkers/targets,
coach texts and the end of turn. A banner in the HUD and a new choice sheet complete the UI.

**Tech Stack:** TypeScript, Vite, Three.js, node:test, Playwright (browser check).

**Spec:** `docs/superpowers/specs/2026-12-13-backgammon-tutorial-design.md`

## Global Constraints

- In-game texts in English; five banner steps "Tutorial · Step x of 5".
- Skip is always visible during the lesson and goes straight to the choice window.
- Invite links and instant multiplayer never start the lesson; players with games > 0 or `tutDone` never get it automatically.
- Events (already whitelisted on the server): `tuts`, `tutx`, `tutd`, `c_on`, `c_ai`, `c_fr`, `c_menu`; lesson start also hits `play`.
- Finishing pays 50 coins; skipping pays nothing.
- No lesson move may count as a game (`save.games`, `tutDone`, ladder, rating stay untouched).

## Review Focus

- Reload in the middle of the lesson: next start shows the lesson again from step 1 (lessonDone only set at finish/skip).
- Undo during a guided move: the guide comes back (one glowing checker again), no stuck state.
- Pause button during the lesson: hidden, so nobody can "resign" a lesson into a lost game.
- A friend joins via the CrazyGames bar during the lesson: lesson is torn down cleanly (banner gone, no lesson hooks active).
- Portrait phone: banner does not cover the opponent card or the Roll button.

---

### Task 1: Lesson script

**Files:**
- Create: `src/lesson.ts`
- Test: `tests/lesson.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface LessonTurn {
    step: [number, number];          // banner number before / after rolling
    title: [string, string];
    pos(): Pos;
    dice: [number, number];
    guide: Move[];                   // forced first moves, then free play
    rollText: string;
    guideText: string[];             // one per guide move
    freeText: string;
    doneText: string;
  }
  export const LESSON_STEPS = 5;
  export const LESSON: LessonTurn[]; // 4 turns: Roll+Move, Hit, Bar, Bear off
  ```
- Values: turn 1 initial position, dice 3-1, guide 7→4 (die 3); turn 2 Pip blot on Pip index 19 (one taken from Pip index 12), dice 5-3, guide 7→4 hit; turn 3 my checker on BAR (one from my index 12), dice 6-4, guide BAR→20; turn 4 me = one checker each on 5, 3, 1, dice 6-6, no guide.

- [ ] **Step 1: Write failing tests** `tests/lesson.test.ts`: steps cover 1..5 in order; every `pos()` passes `validPos`; each guide move is in `new Turn(pos,0,d1,d2).options()` in sequence and `play()` is not null; turn 2 guide `play()` returns `true` (hit); turn 3 has no BAR move with die 6 before entering; turn 4 played with options until `done` gives `winner(pos) === 0`; every turn can be completed (`done`) after the guide.
- [ ] **Step 2:** `npm test` → fails (module missing).
- [ ] **Step 3:** Implement `src/lesson.ts` with the values above and short English texts.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit.

### Task 2: Lesson in the game, banner, choice window

**Files:**
- Modify: `src/game.ts`, `src/save.ts` (`lessonDone: boolean`, default false), `src/ui/screens.ts` (`lessonChoice(g, done: boolean)`, how(): "Play the tutorial"), `index.html` (banner `#lesson` with `#lessonStep`, `#lessonTitle`, `#lessonSkip`), `src/style.css`.

**Interfaces:**
- Consumes: `LESSON`, `LESSON_STEPS`, `LessonTurn` from Task 1.
- Produces on `Game`: `startLesson(): void`, `skipLesson(): void`; private `lesson: { i: number } | null`.

- [ ] **Step 1:** `Game.startLesson()` seats Pip (mode `'ai'`, `LADDER[0]`), hits `tuts` + `play`, hides pause button, shows banner, runs turn 0. Turn start: sync board to `pos()`, phase `roll`, Roll button, coach `rollText`.
- [ ] **Step 2:** Hooks: `rollClick` uses the turn's fixed dice and switches banner to `step[1]`/`title[1]`; `sources()`/`computeTargets()` return only the next guide move while `turn.used.length < guide.length`; `coachForMove` shows guide/free text; `tipWanted` false during the lesson; `endTurn` → lesson turn done (toast `doneText`, next turn after ~1.2 s, or finish).
- [ ] **Step 3:** Finish: `tutd`, `lessonDone = true`, tip bits roll/pick/target/hit/bar/bearoff set, `platform.happytime()`, choice window with +50 coins. Skip: `tutx`, `lessonDone = true`, choice window without coins. Both: `gameplayStop`, banner hidden, pause button back. `enterMenu()` also tears the lesson down.
- [ ] **Step 4:** `screens.lessonChoice`: not closable; "Play online" (primary, `c_on`, menu then `playOnline`), "Keep playing vs Pip" (`c_ai`, `startAi(0)`), "Invite a friend" (`c_fr`, menu then `screens.friend`), "Menu" (`c_menu`). `how()` gets "Play the tutorial" → `startLesson()`.
- [ ] **Step 5:** `boot()`: first start (`!tutDone && games === 0 && !lessonDone`, no invite/instant MP) → `startLesson()` instead of the direct Pip game.
- [ ] **Step 6:** `npx tsc --noEmit` clean, `npm test` passes.
- [ ] **Step 7:** Browser check (dev server with `VITE_EXPOSE=1`, fresh storage, PC 1280×720 and phone 390×844): banner "Step 1 of 5"; roll shows 3-1 and "Step 2 of 5"; only one glowing checker during a guide; playing through all four turns reaches the choice window with +50; Skip from step 1 opens the choice window; each choice lands where it should; no console errors; reload after finishing starts in the menu; screenshots of banner and choice window.
- [ ] **Step 8:** Commit.

### Task 3: Release

- [ ] Bump version shown in the menu to v1.1, `npm run build:crazygames`, smoke test the built zip, update store/update notes, copy to `/home/user/deploy/backgammon-lodge/`, repack ALLES zip, update the web artifact, commit and push.
