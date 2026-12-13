// Spielsteuerung: Menü, die drei Modi (Online, gegen Computer, zu zweit an einem Gerät),
// Würfeln, Ziehen per Tippen oder Ziehen, Rückgängig, Ergebnis, Münzen und Werbung an Pausen.
import * as THREE from 'three';
import { Stage } from './scene/stage.ts';
import { Board, LOC_OFF, locOf } from './scene/board.ts';
import { Dice } from './scene/dice.ts';
import { renderAvatars } from './scene/avatars.ts';
import { boardTheme, checkerTheme, diceTheme } from './scene/themes.ts';
import { type Pos, type Side, type Move, Turn, initial, clone, key, BAR, OFF, pips, borneOff, winner, winValue, openingRoll, apply, hits } from './core/rules.ts';
import { choosePlay } from './core/ai.ts';
import { LADDER, type Character, type Animal, pick } from './characters.ts';
import { audio } from './audio.ts';
import { platform } from './sdk.ts';
import { loadSave, writeSave, today, yesterday, type SaveData } from './save.ts';
import { Funnel } from './funnel.ts';
import { Socket, ident, createRoom, type Msg } from './net.ts';
import { $, openSheet, closeSheet, sheetOpen, toast, coach, bubble, flyCoins } from './ui/ui.ts';
import { fillIcons, ICONS } from './ui/icons.ts';
import * as screens from './ui/screens.ts';
import { LESSON, LESSON_STEPS } from './lesson.ts';

export type Mode = 'ai' | 'local' | 'online';
type Phase = 'idle' | 'opening' | 'roll' | 'waitdice' | 'move' | 'anim' | 'confirm' | 'opp' | 'over';

export interface SeatInfo {
  name: string;
  avatar: string;
  bg: string;
  sub: string;
  bot?: boolean;
  rating?: number;
}

export interface ResultInfo {
  win: boolean;
  /** Sieger aus Sicht des Bildschirms (0 = unten) */
  winner: Side;
  value: 1 | 2 | 3;
  coins: number;
  stars?: number;
  ratingDelta?: number;
  rating?: number;
  reason?: string;
  goalBonus?: number;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const roll1 = () => 1 + Math.floor(Math.random() * 6);
const DAILY = [50, 75, 100, 125, 150, 200, 300];
export const TODAY_GOAL = 3;
const AD_GAP = 180_000;
const EMOTES = ['Hi!', 'Nice move', 'Lucky!', 'Oops', 'Good game', 'Thanks'];
/** Belohnung fürs erste Durchspielen des Tutorials */
export const LESSON_COINS = 50;

// Tipps (Bits in save.tips)
const TIP = { roll: 1, pick: 2, target: 4, hit: 8, bar: 16, bearoff: 32, undo: 64, blot: 128 };

export class Game {
  stage: Stage;
  board = new Board();
  dice = new Dice();
  save: SaveData;
  freshSave: boolean;
  funnel: Funnel;
  avatars: Record<string, string> = {};
  mode: Mode | null = null;
  char: Character | null = null;
  pos: Pos = initial();
  side: Side = 0;
  turn: Turn | null = null;
  phase: Phase = 'idle';
  private gid = 0;
  /** laufendes Tutorial: Index des Zugs, und ob es beim Ende Münzen gibt */
  private lesson: { i: number; pay: boolean } | null = null;
  seats: [SeatInfo, SeatInfo] = [
    { name: 'You', avatar: 'guest', bg: '#2f7fd1', sub: '' },
    { name: 'Pip', avatar: 'penguin', bg: '#3b6ea8', sub: '' },
  ];
  private sel: number | null = null;
  private targets = new Map<number, Move[]>();
  private hitLog: boolean[] = [];
  private confirmT = 0;
  private down: { x: number; y: number; loc: number; drag: boolean; id: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private last = performance.now();
  lastAd = 0;
  sessionGames = 0;
  playedSec = 0;
  // online
  sock: Socket | null = null;
  queue: Socket | null = null;
  room: string | null = null;
  roomKind: 'public' | 'private' = 'public';
  mySeat: Side = 0;
  private netQ: Promise<void> = Promise.resolve();
  private deadline = 0;
  private deadlineMs = 1;
  private deadlineSide: Side = 0;
  private reconnecting = false;
  private lastEmote = 0;
  onlineOver = false;
  rematchAsked = false;
  /** aktueller Spielstand im Online-Raum (Siege je Seite aus Bildschirmsicht) */
  score: [number, number] = [0, 0];

  constructor(host: HTMLElement) {
    const { data, fresh } = loadSave();
    this.save = data;
    this.freshSave = fresh;
    this.funnel = new Funnel(false);
    this.stage = new Stage(host);
    this.stage.scene.add(this.board.group);
    this.board.group.add(this.dice.group);
    this.board.sync(this.pos);
    this.board.onLand = (k) => (k === 'hit' ? audio.hit() : k === 'off' ? audio.off() : audio.place());
    this.dice.onBounce = () => audio.bounce();
    this.applyThemes();
    audio.setMuted(!this.save.sound);
    this.stage.onResize = () => this.layout();
    this.layout();
    this.bindInput();
    this.bindUi();
    const animals: Animal[] = ['guest', 'guest2', ...LADDER.map((c) => c.animal)];
    this.avatars = renderAvatars(this.stage.renderer, animals);
    platform.onMuteChange = () => audio.setDuck(platform.adPlaying || platform.muted ? 0 : 1);
    // CrazyGames kann das Spiel schon stumm starten: Einstellung gleich übernehmen
    platform.onMuteChange();
    platform.onChatChange = () => {
      $('emotes').classList.add('hidden');
      $('emoteBtn').classList.toggle('hidden', this.mode !== 'online' || platform.chatOff);
    };
    // Freund tritt über die CrazyGames-Leiste bei, während das Spiel schon läuft
    platform.onJoinRoom((p) => {
      const code = (p.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 4 || this.room === 'p-' + code) return;
      this.enterMenu();
      this.joinFriend(code);
    });
    document.addEventListener('visibilitychange', () => audio.setHidden(document.hidden));
    requestAnimationFrame(() => this.frame());
  }

  // ------------------------------------------------------------------ Grundgerüst
  applyThemes() {
    this.board.applyTheme(boardTheme(this.save.eq.board), checkerTheme(this.save.eq.chk));
    this.dice.applyTheme(diceTheme(this.save.eq.dice));
  }

  persist() {
    writeSave(this.save);
  }

  private layout() {
    document.body.classList.toggle('portrait', this.stage.portrait);
    // Platz für Spielerkarten und Würfel-Knopf
    if (this.stage.portrait) this.stage.reserve = { top: 0.1, bottom: 0.15, side: 0.015 };
    else {
      const a = window.innerWidth / window.innerHeight;
      const side = a > 1.6 ? 0.13 : a > 1.35 ? 0.09 : 0.06;
      this.stage.reserve = { top: 0.03, bottom: 0.03, side };
    }
    this.stage.setView(this.stage.view, true);
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.stage.update(dt);
    this.board.update(dt);
    this.dice.update(dt);
    audio.update(dt, this.stage.view === 'menu');
    if (this.mode && this.phase !== 'over' && this.phase !== 'idle' && !document.hidden) {
      this.funnel.tick(dt);
      this.playedSec += dt;
    }
    this.updateTimerRing();
    this.stage.render();
    requestAnimationFrame(() => this.frame());
  }

  private isHuman(s: Side) {
    if (this.mode === 'local') return true;
    return s === 0;
  }

  // ------------------------------------------------------------------ Bedienung
  private bindUi() {
    fillIcons();
    $('bOnline').onclick = () => this.ui(() => this.playOnline());
    $('bAi').onclick = () => this.ui(() => screens.ladder(this));
    $('bLocal').onclick = () => this.ui(() => this.startLocal());
    $('bFriend').onclick = () => this.ui(() => screens.friend(this));
    $('bShop').onclick = () => this.ui(() => screens.shop(this));
    $('bBoard').onclick = () => this.ui(() => screens.rankings(this));
    $('bHow').onclick = () => this.ui(() => screens.how(this));
    $('rollBtn').onclick = () => this.rollClick();
    $('undoBtn').onclick = () => this.undo();
    $('doneBtn').onclick = () => this.commit();
    $('pauseBtn').onclick = () => this.ui(() => screens.pause(this));
    $('lessonSkip').onclick = () => this.skipLesson();
    $('soundBtn').onclick = () => this.toggleSound();
    $('emoteBtn').onclick = () => {
      audio.click();
      $('emotes').classList.toggle('hidden');
    };
    const em = $('emotes');
    em.innerHTML = EMOTES.map((t, i) => `<button data-e="${i}">${t}</button>`).join('');
    em.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => this.sendEmote(Number(b.dataset.e))));
    this.updateSoundBtn();
    this.updateCoins();
    window.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (this.phase === 'roll' && !sheetOpen()) this.rollClick();
        else if (this.phase === 'confirm' && !sheetOpen()) this.commit();
      }
      if ((e.key === 'z' || e.key === 'Backspace') && !sheetOpen()) this.undo();
    });
  }

  /** Klick im Menü: Ton freischalten, klicken */
  ui(fn: () => void) {
    audio.unlock();
    audio.click();
    fn();
  }

  toggleSound() {
    audio.unlock();
    this.save.sound = !this.save.sound;
    audio.setMuted(!this.save.sound);
    this.updateSoundBtn();
    this.persist();
  }

  private updateSoundBtn() {
    $('soundBtn').innerHTML = this.save.sound ? ICONS.soundOn : ICONS.soundOff;
  }

  updateCoins(bump = false) {
    $('coins').textContent = this.save.coins.toLocaleString('en-US');
    if (bump) {
      const p = $('coinPill');
      p.classList.remove('bump');
      void p.offsetWidth;
      p.classList.add('bump');
    }
  }

  addCoins(n: number, from?: { x: number; y: number }) {
    if (n <= 0) return;
    this.save.coins += n;
    this.persist();
    if (from) {
      let k = 0;
      flyCoins(from.x, from.y, Math.min(12, 4 + Math.floor(n / 25)), () => {
        if (k++ === 0) audio.coin();
        this.updateCoins(true);
      });
    } else this.updateCoins(true);
  }

  private bindInput() {
    const el = this.stage.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', () => {
      if (this.down?.drag) this.board.endDrag();
      this.down = null;
    });
  }

  private ray(e: PointerEvent): THREE.Ray {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    return this.raycaster.ray;
  }

  private locAt(e: PointerEvent): number | null {
    const pk = this.board.pick(this.ray(e));
    if (!pk) return null;
    if (pk.kind === 'off') return LOC_OFF;
    if (pk.kind === 'bar') return BAR;
    return locOf(this.side, pk.abs);
  }

  private canInput() {
    return this.phase === 'move' && !!this.turn && this.isHuman(this.side) && !sheetOpen();
  }

  private onDown(e: PointerEvent) {
    audio.unlock();
    $('emotes').classList.add('hidden');
    if (this.phase === 'roll' && this.isHuman(this.side) && !sheetOpen() && this.mode) {
      // Tippen aufs Brett würfelt auch
      this.rollClick();
      return;
    }
    if (!this.canInput()) return;
    const loc = this.locAt(e);
    if (this.sel !== null && loc !== null && this.targets.has(loc)) {
      this.doMove(loc);
      return;
    }
    const src = this.sources();
    if (loc !== null && src.includes(loc)) {
      if (this.sel === loc) {
        const q = this.quickTarget(loc);
        if (q !== null) {
          this.doMove(q);
          return;
        }
      }
      this.select(loc);
      this.down = { x: e.clientX, y: e.clientY, loc, drag: false, id: e.pointerId };
      try {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* egal */
      }
    } else if (loc !== BAR || this.sel === null) {
      this.select(null);
    }
  }

  private onMove(e: PointerEvent) {
    const d = this.down;
    if (!d || d.id !== e.pointerId || !this.canInput()) return;
    if (!d.drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) {
      d.drag = true;
      this.board.startDrag(this.side, d.loc);
    }
    if (d.drag) this.board.dragTo(this.ray(e));
  }

  private onUp(e: PointerEvent) {
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    this.down = null;
    if (!d.drag) return;
    const loc = this.canInput() ? this.locAt(e) : null;
    if (loc !== null && this.targets.has(loc)) this.doMove(loc);
    else this.board.endDrag();
  }

  // ------------------------------------------------------------------ Ziehen
  /** Pflichtzug des Tutorials, solange einer offen ist */
  private lessonGuide(): Move | null {
    if (!this.lesson || !this.turn) return null;
    return LESSON[this.lesson.i].guide[this.turn.used.length] ?? null;
  }

  private sources(): number[] {
    if (!this.turn) return [];
    const g = this.lessonGuide();
    if (g) return [g.from];
    const s = new Set<number>();
    for (const m of this.turn.options()) s.add(m.from);
    return [...s];
  }

  /** alle Ziele eines Steins, auch über mehrere Würfel (Kette) */
  private computeTargets(from: number) {
    const g = this.lessonGuide();
    if (g) return new Map<number, Move[]>(g.from === from ? [[g.to === OFF ? LOC_OFF : g.to, [g]]] : []);
    const res = new Map<number, { chain: Move[]; hitsOnWay: number }>();
    const walk = (t: Turn, at: number, chain: Move[], hitsOnWay: number) => {
      for (const m of t.options()) {
        if (m.from !== at) continue;
        const k = m.to === OFF ? LOC_OFF : m.to;
        const c = chain.concat(m);
        const prev = res.get(k);
        if (!prev || prev.chain.length > c.length || (prev.chain.length === c.length && prev.hitsOnWay > hitsOnWay)) res.set(k, { chain: c, hitsOnWay });
        if (m.to !== OFF) {
          const t2 = t.clone();
          const h = t2.play(m);
          walk(t2, m.to, c, hitsOnWay + (h ? 1 : 0));
        }
      }
    };
    if (this.turn) walk(this.turn, from, [], 0);
    const out = new Map<number, Move[]>();
    for (const [k, v] of res) out.set(k, v.chain);
    return out;
  }

  /** zweites Tippen auf denselben Stein: mit dem höchsten Würfel ziehen */
  private quickTarget(from: number): number | null {
    if (!this.turn) return null;
    const g = this.lessonGuide();
    if (g) return g.from === from ? (g.to === OFF ? LOC_OFF : g.to) : null;
    let best: Move | null = null;
    for (const m of this.turn.options()) if (m.from === from && (!best || m.die > best.die)) best = m;
    if (!best) return null;
    return best.to === OFF ? LOC_OFF : best.to;
  }

  private select(loc: number | null) {
    this.sel = loc;
    this.targets = loc === null ? new Map() : this.computeTargets(loc);
    this.board.setSelected(this.side, loc);
    this.board.setTargets(this.side, [...this.targets.keys()]);
    if (loc !== null) {
      audio.click();
      if (this.tipWanted(TIP.target)) coach('Now tap a glowing spot. Each die moves one checker that many points.');
    } else this.coachForMove();
  }

  private refreshMarks() {
    if (!this.turn || this.phase !== 'move' || !this.isHuman(this.side)) {
      this.board.clearMarks();
      return;
    }
    const src = this.sources();
    this.board.setSources(this.side, src);
    if (this.sel !== null && !src.includes(this.sel)) this.sel = null;
    this.select(this.sel);
  }

  private async doMove(target: number) {
    const chain = this.targets.get(target);
    const t = this.turn;
    if (!chain || !t) return;
    const gid = this.gid;
    this.phase = 'anim';
    this.sel = null;
    this.targets = new Map();
    this.board.clearMarks();
    coach(null);
    for (const m of chain) {
      const h = t.play(m);
      if (h === null) break;
      this.hitLog.push(h);
      this.updateDiceUsed();
      await this.board.move(this.side, m, h);
      if (gid !== this.gid) return;
      if (h) this.onHit(this.side);
      this.updateCards();
    }
    if (gid !== this.gid || this.turn !== t) return;
    this.setTip(TIP.pick);
    this.setTip(TIP.target);
    if (t.done) this.enterConfirm();
    else {
      this.phase = 'move';
      this.showUndo(true);
      this.refreshMarks();
    }
  }

  private async undo() {
    if (!this.turn || !this.isHuman(this.side) || (this.phase !== 'move' && this.phase !== 'confirm')) return;
    if (!this.turn.used.length) return;
    clearTimeout(this.confirmT);
    const m = this.turn.undo();
    const hit = this.hitLog.pop() ?? false;
    if (!m) return;
    audio.click();
    this.setTip(TIP.undo);
    this.phase = 'anim';
    this.board.clearMarks();
    $('doneBtn').classList.add('hidden');
    this.board.sync(this.turn.pos);
    void hit;
    this.updateDiceUsed();
    this.updateCards();
    this.phase = 'move';
    this.showUndo(this.turn.used.length > 0);
    this.refreshMarks();
  }

  private showUndo(on: boolean) {
    $('undoBtn').classList.toggle('hidden', !on);
  }

  private enterConfirm() {
    this.phase = 'confirm';
    this.board.clearMarks();
    this.showUndo(true);
    const d = $('doneBtn');
    d.classList.remove('hidden');
    const c = d.querySelector<SVGCircleElement>('.ring circle')!;
    c.style.transition = 'none';
    c.style.strokeDashoffset = '0';
    void c.getBoundingClientRect();
    const ms = this.save.tutDone ? 1500 : 2600;
    c.style.transition = `stroke-dashoffset ${ms}ms linear`;
    c.style.strokeDashoffset = '100';
    clearTimeout(this.confirmT);
    this.confirmT = window.setTimeout(() => this.commit(), ms);
    if (this.tipWanted(TIP.undo) && this.save.games < 1) coach('Changed your mind? Tap Undo. Otherwise the turn ends by itself.');
  }

  private commit() {
    if (this.phase !== 'confirm' || !this.turn) return;
    clearTimeout(this.confirmT);
    $('doneBtn').classList.add('hidden');
    this.showUndo(false);
    coach(null);
    audio.click();
    if (this.mode === 'online') {
      this.sock?.send({ t: 'play', moves: this.turn.used });
      this.pos = clone(this.turn.pos);
      this.turn = null;
      this.phase = 'opp';
      this.setActive(1);
      this.updateCards();
      return;
    }
    this.endTurn();
  }

  private updateDiceUsed() {
    const t = this.turn;
    if (!t) return;
    if (t.d1 === t.d2) {
      const u = t.used.length;
      this.dice.setUsed(Math.min(u, 2) / 2, Math.max(0, u - 2) / 2);
      const left = t.needed - u;
      $('movesLeft').textContent = left > 0 && this.isHuman(t.side) ? `${left} move${left > 1 ? 's' : ''} left` : '';
    } else {
      const r = t.remaining;
      const done = t.done;
      this.dice.setUsed(r.includes(t.d1) && !done ? 0 : 1, r.includes(t.d2) && !done ? 0 : 1);
      $('movesLeft').textContent = '';
    }
  }

  // ------------------------------------------------------------------ Karten, Tipps
  updateCards() {
    const p = this.turn ? this.turn.pos : this.pos;
    $('pipsMe').textContent = String(pips(p, 0));
    $('pipsOpp').textContent = String(pips(p, 1));
    $('offMe').textContent = String(borneOff(p, 0));
    $('offOpp').textContent = String(borneOff(p, 1));
  }

  setSeats() {
    const [me, op] = this.seats;
    const fill = (k: 'Me' | 'Opp', s: SeatInfo) => {
      ($(('av' + k)) as HTMLImageElement).src = this.avatars[s.avatar] || this.avatars.guest;
      $('av' + k).parentElement!.style.background = s.bg;
      $('name' + k).innerHTML = '';
      $('name' + k).append(document.createTextNode(s.name));
      if (s.bot) {
        const tg = document.createElement('span');
        tg.className = 'tagbot';
        tg.textContent = 'BOT';
        $('name' + k).append(tg);
      }
      $('sub' + k).textContent = s.sub;
    };
    fill('Me', me);
    fill('Opp', op);
    this.updateCards();
  }

  private setActive(s: Side | null) {
    $('cardMe').classList.toggle('active', s === 0);
    $('cardOpp').classList.toggle('active', s === 1);
  }

  private tipWanted(bit: number) {
    return !this.lesson && !(this.save.tips & bit) && this.mode !== 'online';
  }

  private setTip(bit: number) {
    if (this.lesson || this.save.tips & bit) return;
    this.save.tips |= bit;
    this.persist();
  }

  private coachForMove() {
    if (!this.turn || this.phase !== 'move' || !this.isHuman(this.side) || this.mode === 'online') return coach(null);
    if (this.lesson) {
      const L = LESSON[this.lesson.i];
      const k = this.turn.used.length;
      return coach(k < L.guide.length ? L.guideText[k] : L.freeText);
    }
    const me = this.turn.pos.b[this.side];
    if (me[BAR] > 0 && this.tipWanted(TIP.bar)) {
      this.setTip(TIP.bar);
      return coach('A checker on the bar must come back in first, in the far home board.');
    }
    if (this.turn.options().some((m) => m.to === OFF) && this.tipWanted(TIP.bearoff)) {
      this.setTip(TIP.bearoff);
      return coach('All checkers are home! Move them off the board into the tray to win.');
    }
    if (this.tipWanted(TIP.pick)) return coach('Glowing checkers can move. Tap one, or drag it.');
    coach(null);
  }

  private onHit(by: Side) {
    if (this.mode === 'ai' && this.char) {
      if (by === 1) bubble('bubbleOpp', pick(this.char.lines.hit));
      else bubble('bubbleOpp', pick(this.char.lines.hurt));
    }
    if (by === 0 && this.tipWanted(TIP.hit) && this.mode !== 'local') {
      this.setTip(TIP.hit);
      toast('Hit! Their checker goes to the bar.', 2200);
    }
  }

  // ------------------------------------------------------------------ Menü
  enterMenu() {
    this.gid++;
    this.lessonOff();
    this.leaveOnline();
    this.mode = null;
    this.phase = 'idle';
    this.turn = null;
    clearTimeout(this.confirmT);
    platform.gameplayStop();
    platform.hideInviteButton();
    closeSheet();
    coach(null);
    this.pos = initial();
    this.board.sync(this.pos);
    this.board.clearMarks();
    this.dice.hide();
    this.stage.setView('menu');
    document.body.classList.remove('ingame', 'show-coins');
    $('hud').classList.add('hidden');
    $('menu').classList.remove('hidden');
    $('topbar').classList.remove('hidden');
    this.refreshMenu();
    this.maybeDaily();
  }

  refreshMenu() {
    $('mRating').textContent = `Ranked · ${this.save.rating}`;
    const c = LADDER[Math.min(this.save.ladder, LADDER.length - 1)];
    $('mLadder').textContent = `${c.name} · ${this.save.ladder + 1} of ${LADDER.length}`;
    this.updateCoins();
  }

  private maybeDaily() {
    if (!this.save.tutDone) return;
    const d = today();
    if (this.save.day === d) return;
    const streak = this.save.day === yesterday() ? this.save.streak + 1 : 1;
    const amount = DAILY[Math.min(streak, DAILY.length) - 1];
    setTimeout(() => {
      if (this.mode || sheetOpen()) return;
      screens.daily(this, streak, amount, DAILY, () => {
        this.funnel.hit('daily');
        if (streak >= 3) this.funnel.hit('streak3');
        this.save.day = d;
        this.save.streak = streak;
        const r = $('coinPill').getBoundingClientRect();
        this.addCoins(amount, { x: window.innerWidth / 2, y: window.innerHeight / 2 + r.height });
      });
    }, 900);
  }

  private enterGameView() {
    closeSheet();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('topbar').classList.add('hidden');
    document.body.classList.remove('show-coins');
    $('emotes').classList.add('hidden');
    $('emoteBtn').classList.toggle('hidden', this.mode !== 'online' || platform.chatOff);
    document.body.classList.add('ingame');
    this.stage.setView('game');
    this.setTimer(null, 0);
  }

  // ------------------------------------------------------------------ Tutorial
  /** kurzes Tutorial gegen Pip: vier Züge mit festen Würfeln, fünf Schritte im Banner */
  startLesson() {
    this.leaveOnline();
    const c = LADDER[0];
    this.mode = 'ai';
    this.char = c;
    this.seats = [
      { name: this.save.name || 'You', avatar: 'guest', bg: '#2f7fd1', sub: `${this.save.wins} wins` },
      { name: c.name, avatar: c.animal, bg: c.bg, sub: c.title },
    ];
    this.lesson = { i: 0, pay: !this.save.lessonDone };
    this.funnel.hit('tuts');
    this.funnel.hit('play');
    this.enterGameView();
    this.setSeats();
    $('pauseBtn').classList.add('hidden');
    $('lesson').classList.remove('hidden');
    platform.gameplayStart();
    this.lessonTurn(0);
    setTimeout(() => this.lesson && bubble('bubbleOpp', pick(c.lines.hello)), 900);
  }

  private lessonBanner(step: number, title: string) {
    $('lessonStep').textContent = `Tutorial · Step ${step} of ${LESSON_STEPS}`;
    $('lessonTitle').textContent = title;
    $('lessonDots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k < step));
  }

  private lessonTurn(i: number) {
    if (!this.lesson) return;
    const L = LESSON[i];
    this.gid++;
    this.lesson.i = i;
    clearTimeout(this.confirmT);
    this.pos = L.pos();
    this.turn = null;
    this.sel = null;
    this.targets = new Map();
    this.board.sync(this.pos);
    this.board.clearMarks();
    this.dice.hide();
    this.hideButtons();
    this.side = 0;
    this.setActive(0);
    this.updateCards();
    this.lessonBanner(L.step[0], L.title[0]);
    this.phase = 'roll';
    $('rollBtn').classList.remove('hidden');
    coach(L.rollText);
  }

  private async lessonTurnDone() {
    if (!this.lesson) return;
    const gid = this.gid;
    const i = this.lesson.i;
    this.phase = 'anim';
    this.setActive(null);
    coach(LESSON[i].doneText);
    if (i === LESSON.length - 1) {
      this.lessonFinish();
      return;
    }
    audio.pop();
    await wait(2200);
    if (gid !== this.gid || !this.lesson) return;
    this.lessonTurn(i + 1);
  }

  private async lessonFinish() {
    const gid = this.gid;
    const pay = this.lesson?.pay ?? false;
    this.funnel.hit('tutd');
    this.save.lessonDone = true;
    this.save.tips |= TIP.roll | TIP.pick | TIP.target | TIP.hit | TIP.bar | TIP.bearoff;
    this.persist();
    platform.happytime();
    audio.win();
    toast('Tutorial complete!', 1800);
    if (this.char) bubble('bubbleOpp', pick(this.char.lines.lose), 2600);
    await wait(2000);
    if (gid !== this.gid) return;
    this.lessonEnd();
    screens.lessonChoice(this, true, pay ? LESSON_COINS : 0);
  }

  /** Skip im Banner: Tutorial beenden, Auswahl ohne Münzen */
  skipLesson() {
    if (!this.lesson) return;
    audio.unlock();
    audio.click();
    this.funnel.hit('tutx');
    this.save.lessonDone = true;
    this.lessonEnd();
    screens.lessonChoice(this, false, 0);
  }

  private lessonOff() {
    this.lesson = null;
    $('lesson').classList.add('hidden');
    $('pauseBtn').classList.remove('hidden');
  }

  private lessonEnd() {
    this.gid++;
    this.lessonOff();
    clearTimeout(this.confirmT);
    coach(null);
    this.turn = null;
    this.phase = 'idle';
    this.sel = null;
    this.targets = new Map();
    this.board.clearMarks();
    this.hideButtons();
    this.setActive(null);
    platform.gameplayStop();
    this.persist();
  }

  // ------------------------------------------------------------------ Gegen Computer / lokal
  startAi(idx: number) {
    this.leaveOnline();
    const c = LADDER[Math.max(0, Math.min(LADDER.length - 1, idx))];
    this.mode = 'ai';
    this.char = c;
    this.seats = [
      { name: this.save.name || 'You', avatar: 'guest', bg: '#2f7fd1', sub: `${this.save.wins} wins` },
      { name: c.name, avatar: c.animal, bg: c.bg, sub: c.title },
    ];
    this.newLocalGame();
    setTimeout(() => bubble('bubbleOpp', pick(c.lines.hello)), 900);
  }

  startLocal() {
    this.leaveOnline();
    this.mode = 'local';
    this.char = null;
    this.funnel.hit('local');
    this.seats = [
      { name: 'Player 1', avatar: 'guest', bg: '#2f7fd1', sub: 'Bottom' },
      { name: 'Player 2', avatar: 'guest2', bg: '#2f8f5a', sub: 'Top' },
    ];
    this.newLocalGame();
  }

  private async newLocalGame() {
    const gid = ++this.gid;
    this.funnel.hit('play');
    this.enterGameView();
    this.setSeats();
    this.pos = initial();
    this.turn = null;
    this.board.sync(this.pos);
    this.board.clearMarks();
    this.dice.hide();
    this.hideButtons();
    this.phase = 'opening';
    this.setActive(null);
    platform.gameplayStart();
    await wait(1100);
    if (gid !== this.gid) return;
    let [a, b] = openingRoll(Math.random);
    // erstes Spiel überhaupt: der Spieler fängt an (mehr Spaß, sofort selbst ziehen)
    if (!this.save.tutDone && a < b) [a, b] = [b, a];
    if (!this.save.tutDone) coach('Each player rolls one die. The higher die moves first, using both dice.');
    audio.shake();
    await this.dice.rollOpening(a, b);
    if (gid !== this.gid) return;
    const first: Side = a > b ? 0 : 1;
    toast(`${this.seats[first].name} ${first === 0 && this.mode !== 'local' ? 'go' : 'goes'} first`, 1300);
    await wait(900);
    if (gid !== this.gid) return;
    this.dice.gather(first);
    await wait(500);
    if (gid !== this.gid) return;
    this.side = first;
    this.setActive(first);
    this.startTurn(first, Math.max(a, b), Math.min(a, b));
  }

  private hideButtons() {
    $('rollBtn').classList.add('hidden');
    $('doneBtn').classList.add('hidden');
    this.showUndo(false);
    $('movesLeft').textContent = '';
  }

  /** Spieler s ist mit diesem Wurf dran (lokal/KI) */
  private async startTurn(s: Side, a: number, b: number) {
    const gid = this.gid;
    this.side = s;
    this.turn = new Turn(this.pos, s, a, b);
    this.hitLog = [];
    this.updateDiceUsed();
    if (this.turn.needed === 0) {
      toast(this.isHuman(s) && this.mode !== 'local' ? 'No legal moves' : `${this.seats[s].name} can't move`, 1500);
      this.dice.setUsed(1, 1);
      await wait(1500);
      if (gid !== this.gid) return;
      this.endTurn();
      return;
    }
    if (this.isHuman(s)) {
      this.phase = 'move';
      if (a === b) toast('Doubles! Move four times.', 1300);
      this.refreshMarks();
      this.coachForMove();
    } else this.aiMove(gid);
  }

  private async aiMove(gid: number) {
    const t = this.turn!;
    const c = this.char!;
    this.phase = 'anim';
    if (t.d1 === t.d2 && Math.random() < 0.4) bubble('bubbleOpp', pick(c.lines.doubles));
    await wait(350 + Math.random() * 450);
    if (gid !== this.gid) return;
    const moves = choosePlay(this.pos, 1, t.d1, t.d2, c.level);
    for (const m of moves) {
      if (gid !== this.gid) return;
      const h = t.play(m);
      if (h === null) break;
      this.updateDiceUsed();
      await this.board.move(1, m, h);
      if (gid !== this.gid) return;
      if (h) this.onHit(1);
      this.updateCards();
      await wait(140);
    }
    if (gid !== this.gid) return;
    this.endTurn();
  }

  private endTurn() {
    if (!this.turn) return;
    this.pos = clone(this.turn.pos);
    this.turn = null;
    this.board.clearMarks();
    this.hideButtons();
    this.updateCards();
    if (this.lesson) {
      this.lessonTurnDone();
      return;
    }
    const w = winner(this.pos);
    if (w !== null) {
      this.localOver(w, winValue(this.pos, w));
      return;
    }
    this.side = (this.side ^ 1) as Side;
    this.rollPhase();
  }

  private rollPhase() {
    this.phase = 'roll';
    this.setActive(this.side);
    if (this.mode === 'online') {
      if (this.side === 0) {
        $('rollBtn').classList.remove('hidden');
        audio.turn();
      }
      return;
    }
    if (this.isHuman(this.side)) {
      $('rollBtn').classList.remove('hidden');
      if (this.tipWanted(TIP.roll)) coach('Your turn! Tap Roll (or the board) to throw the dice.');
      if (this.mode === 'local') toast(`${this.seats[this.side].name}'s turn`, 1100);
    } else {
      const gid = this.gid;
      setTimeout(async () => {
        if (gid !== this.gid || this.phase !== 'roll') return;
        const a = roll1(), b = roll1();
        await this.showRoll(1, a, b);
        if (gid !== this.gid) return;
        this.startTurn(1, a, b);
      }, 650);
    }
  }

  private async showRoll(s: Side, a: number, b: number) {
    $('rollBtn').classList.add('hidden');
    this.phase = 'anim';
    audio.shake();
    await this.dice.roll(s, a, b);
  }

  private async rollClick() {
    if (this.phase !== 'roll' || !this.isHuman(this.side)) return;
    audio.unlock();
    coach(null);
    this.setTip(TIP.roll);
    if (this.mode === 'online') {
      $('rollBtn').classList.add('hidden');
      this.phase = 'waitdice';
      this.sock?.send({ t: 'roll' });
      return;
    }
    const gid = this.gid;
    const L = this.lesson ? LESSON[this.lesson.i] : null;
    const [a, b] = L ? L.dice : [roll1(), roll1()];
    await this.showRoll(this.side, a, b);
    if (gid !== this.gid) return;
    if (L) this.lessonBanner(L.step[1], L.title[1]);
    this.startTurn(this.side, a, b);
  }

  private localOver(w: Side, value: 1 | 2 | 3) {
    this.phase = 'over';
    this.setActive(null);
    platform.gameplayStop();
    this.sessionGames++;
    this.save.games++;
    const first = !this.save.tutDone;
    this.save.tutDone = true;
    const info: ResultInfo = { win: w === 0, winner: w, value, coins: 0 };
    if (this.mode === 'ai' && this.char) {
      const idx = LADDER.indexOf(this.char);
      if (w === 0) {
        this.save.wins++;
        if (value > 1) this.save.gammons++;
        info.coins = this.char.reward * value;
        info.stars = value;
        const before = this.save.stars[idx] ?? 0;
        // erster Sieg gegen diesen Gegner: doppelt
        if (before === 0) info.coins *= 2;
        this.save.stars[idx] = Math.max(before, value);
        if (idx === this.save.ladder && idx < LADDER.length - 1) this.save.ladder = idx + 1;
        // Leiter-Fortschritt für die Statistik (Gegner 3, 5, 8 erreicht, letzten besiegt)
        if (this.save.ladder >= 2) this.funnel.hit('lad3');
        if (this.save.ladder >= 4) this.funnel.hit('lad5');
        if (this.save.ladder >= 7) this.funnel.hit('lad8');
        if (idx === LADDER.length - 1) this.funnel.hit('champ');
        bubble('bubbleOpp', pick(this.char.lines.lose), 3000);
        platform.happytime();
        this.funnel.hit('win1');
      } else {
        info.coins = Math.max(5, Math.round(this.char.reward * 0.15));
        bubble('bubbleOpp', pick(this.char.lines.win), 3000);
      }
    }
    if (this.mode !== 'local') info.goalBonus = this.countToday();
    this.funnel.hit('g1');
    if (this.save.games >= 3) this.funnel.hit('g3');
    if (this.save.games >= 10) this.funnel.hit('g10');
    this.persist();
    if (w === 0 || this.mode === 'local') audio.win();
    else audio.lose();
    if (first) this.funnel.hit('tut');
    setTimeout(() => screens.result(this, info), 1300);
  }

  /** Spiele heute zählen; liefert den Bonus, wenn das Tagesziel gerade erreicht wurde */
  countToday(): number {
    const d = today();
    if (this.save.todayDay !== d) {
      this.save.todayDay = d;
      this.save.todayGames = 0;
    }
    this.save.todayGames++;
    return this.save.todayGames === TODAY_GOAL ? 150 : 0;
  }

  /** Werbung an einer natürlichen Pause (nach einem Spiel), höchstens alle 3 Minuten, nicht nach dem ersten Spiel */
  async adBreak() {
    if (!platform.active || this.sessionGames < 2) return;
    if (performance.now() - this.lastAd < AD_GAP) return;
    this.lastAd = performance.now();
    audio.setDuck(0);
    await platform.midgame();
    audio.setDuck(1);
  }

  rematch() {
    if (this.mode === 'ai' && this.char) this.startAi(LADDER.indexOf(this.char));
    else if (this.mode === 'local') this.startLocal();
    else if (this.mode === 'online') {
      this.rematchAsked = true;
      this.sock?.send({ t: 'rematch' });
    }
  }

  resign() {
    if (this.mode === 'online') {
      this.sock?.send({ t: 'resign' });
      closeSheet();
      return;
    }
    if (this.mode === 'ai') {
      this.gid++;
      this.board.clearMarks();
      this.hideButtons();
      this.turn = null;
      this.localOver(1, 1);
    } else this.enterMenu();
  }

  // ------------------------------------------------------------------ Online
  private fromServer(p: Pos): Pos {
    return { b: [p.b[this.mySeat].slice(), p.b[this.mySeat ^ 1].slice()] };
  }

  private ls(serverSide: number): Side {
    return ((serverSide ^ this.mySeat) & 1) as Side;
  }

  leaveOnline() {
    if (this.queue) {
      const q = this.queue;
      this.queue = null;
      q.close();
    }
    if (this.sock) {
      const s = this.sock;
      this.sock = null;
      if (this.mode === 'online' && !this.onlineOver && this.phase !== 'idle') s.send({ t: 'resign' });
      s.close();
    }
    this.room = null;
    platform.hideInviteButton();
    platform.leftRoom();
  }

  async playOnline() {
    this.leaveOnline();
    this.funnel.hit('q1');
    screens.searching(this);
    const q = new Socket();
    this.queue = q;
    q.onMsg = (m) => {
      if (this.queue !== q) return;
      if (m.t === 'match') {
        this.queue = null;
        q.close();
        platform.updateRoom({ roomId: String(m.room), isJoinable: false });
        this.joinRoom(String(m.room), 'public');
      } else if (m.t === 'wait') screens.searchInfo(Number(m.n) || 0);
    };
    q.onClose = (byUs) => {
      if (byUs || this.queue !== q) return;
      this.queue = null;
      screens.netError(this, 'Lost connection to the lodge server.');
    };
    try {
      const id = await ident(this.save.pid);
      if (this.queue !== q) return;
      await q.open('/ws/queue', id);
    } catch {
      if (this.queue !== q) return;
      this.queue = null;
      screens.netError(this, "Can't reach the online lodge right now.");
    }
  }

  cancelSearch() {
    if (this.queue) {
      const q = this.queue;
      this.queue = null;
      q.close();
    }
    closeSheet();
  }

  async createFriendRoom() {
    this.leaveOnline();
    this.funnel.hit('frn');
    screens.friendWaiting(this, null);
    const code = await createRoom();
    if (!code) {
      screens.netError(this, "Can't create a room right now.");
      return;
    }
    screens.friendWaiting(this, code);
    platform.showInviteButton({ room: code });
    // sofort beitretbar: Freunde können über CrazyGames dazukommen
    platform.updateRoom({ roomId: 'p-' + code, isJoinable: true, inviteParams: { room: code } });
    this.joinRoom('p-' + code, 'private');
  }

  joinFriend(code: string) {
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (c.length < 4) return;
    this.leaveOnline();
    this.funnel.hit('frj');
    screens.connecting(this);
    platform.updateRoom({ roomId: 'p-' + c, isJoinable: false });
    this.joinRoom('p-' + c, 'private');
  }

  inviteUrl(code: string) {
    const cg = platform.inviteLink({ room: code });
    if (cg) return cg;
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('room', code);
    return u.toString();
  }

  private async joinRoom(room: string, kind: 'public' | 'private', retry = 0): Promise<void> {
    const s = new Socket();
    this.sock = s;
    this.room = room;
    this.roomKind = kind;
    s.onMsg = (m) => {
      if (this.sock !== s) return;
      this.netQ = this.netQ.then(() => this.onNet(m)).catch((e) => console.warn('net', e));
    };
    s.onClose = (byUs) => {
      if (byUs || this.sock !== s) return;
      this.reconnect();
    };
    try {
      const id = await ident(this.save.pid);
      if (this.sock !== s) return;
      await s.open('/ws/room/' + encodeURIComponent(room), id);
    } catch {
      if (this.sock !== s) return;
      if (retry < 2) {
        await wait(800);
        if (this.sock !== s) return;
        return this.joinRoom(room, kind, retry + 1);
      }
      this.sock = null;
      platform.leftRoom();
      screens.netError(this, "Couldn't join the table.");
    }
  }

  private async reconnect() {
    if (this.reconnecting || !this.room) return;
    if (this.onlineOver && this.mode === 'online') {
      toast('Opponent left the table', 2000);
      return;
    }
    this.reconnecting = true;
    const room = this.room;
    toast('Reconnecting…', 3000);
    for (let i = 0; i < 5 && this.room === room; i++) {
      await wait(1000 * Math.pow(2, i));
      if (this.room !== room) break;
      const s = new Socket();
      this.sock = s;
      s.onMsg = (m) => {
        if (this.sock !== s) return;
        this.netQ = this.netQ.then(() => this.onNet(m)).catch((e) => console.warn('net', e));
      };
      s.onClose = (byUs) => {
        if (byUs || this.sock !== s) return;
        this.reconnecting = false;
        this.reconnect();
      };
      try {
        await s.open('/ws/room/' + encodeURIComponent(room), await ident(this.save.pid));
        this.reconnecting = false;
        return;
      } catch {
        /* nächster Versuch */
      }
    }
    this.reconnecting = false;
    if (this.room === room) {
      this.sock = null;
      platform.leftRoom();
      screens.netError(this, 'Connection to the table was lost.');
    }
  }

  private seatInfo(raw: { name?: string; rating?: number; bot?: boolean; avatar?: string }, mine: boolean): SeatInfo {
    const name = String(raw?.name || 'Player').slice(0, 24);
    const av = (raw?.avatar as Animal) || (mine ? 'guest' : 'guest2');
    const ch = LADDER.find((c) => c.animal === av);
    return { name: mine ? `${name}` : name, avatar: av, bg: ch?.bg || (mine ? '#2f7fd1' : '#2f8f5a'), sub: `Rating ${raw?.rating ?? 1200}`, bot: !!raw?.bot, rating: raw?.rating };
  }

  private applyServerSeats(m: Msg) {
    if (!Array.isArray(m.seats)) return;
    const me = m.seats[this.mySeat] || {};
    const op = m.seats[this.mySeat ^ 1] || {};
    this.seats = [this.seatInfo(me, true), this.seatInfo(op, false)];
    if (typeof me.rating === 'number') {
      this.save.rating = me.rating;
      if (typeof me.name === 'string') this.save.name = me.name;
    }
    this.setSeats();
  }

  private setTimer(s: Side | null, ms: number, total = 60_000) {
    if (s === null || !ms) {
      this.deadline = 0;
      return;
    }
    this.deadline = performance.now() + ms;
    this.deadlineMs = total;
    this.deadlineSide = s;
  }

  private updateTimerRing() {
    const on = this.deadline > 0 && this.mode === 'online' && this.phase !== 'over';
    for (const [k, s] of [['cardMe', 0], ['cardOpp', 1]] as [string, Side][]) {
      const svg = $(k).querySelector<SVGElement>('.timer')!;
      const c = svg.querySelector('circle')!;
      if (!on || this.deadlineSide !== s) {
        c.style.strokeDashoffset = '100';
        continue;
      }
      const left = Math.max(0, this.deadline - performance.now());
      const f = left / this.deadlineMs;
      c.style.strokeDashoffset = String(100 - f * 100);
      svg.classList.toggle('low', left < 10_000);
    }
  }

  private async onNet(m: Msg) {
    switch (m.t) {
      case 'sync':
        return this.netSync(m);
      case 'start':
        return this.netStart(m);
      case 'dice':
        return this.netDice(m);
      case 'played':
        return this.netPlayed(m);
      case 'turn':
        this.side = this.ls(m.turn);
        this.setTimer(this.side, m.ms, m.total);
        this.rollPhase();
        return;
      case 'timer':
        this.setTimer(this.ls(m.side), m.ms, m.total);
        return;
      case 'over':
        return this.netOver(m);
      case 'emote':
        if (this.ls(m.side) === 1 && !platform.chatOff) {
          bubble('bubbleOpp', EMOTES[m.id] ?? '…');
          audio.pop();
        }
        return;
      case 'presence':
        if (this.ls(m.side) === 1) toast(m.connected ? `${this.seats[1].name} is back` : `${this.seats[1].name} disconnected…`, 2200);
        return;
      case 'rematch':
        if (this.ls(m.side) === 1 && !this.rematchAsked) screens.rematchOffer(this);
        return;
      case 'left':
        this.onlineOver = true;
        screens.opponentLeft(this);
        return;
      case 'joined':
        if (this.roomKind === 'private') toast('Friend joined!', 1500);
        return;
      case 'err':
        if (m.code === 'full' || m.code === 'gone') platform.leftRoom();
        if (m.code === 'full') screens.netError(this, 'That table is full.');
        else if (m.code === 'gone') screens.netError(this, 'That room does not exist anymore.');
        else toast(String(m.msg || 'Server error'), 2000);
        return;
    }
  }

  private netSync(m: Msg) {
    this.mySeat = (m.you & 1) as Side;
    if (m.phase === 'waiting') {
      // privater Raum: auf den Freund warten
      if (Array.isArray(m.seats)) this.applyServerSeats(m);
      if (m.code && !sheetOpen()) screens.friendWaiting(this, m.code);
      if (m.code && this.room) platform.updateRoom({ roomId: this.room, isJoinable: true, inviteParams: { room: String(m.code) } });
      return;
    }
    // Wiederaufnahme mitten im Spiel
    this.mode = 'online';
    this.char = null;
    this.gid++;
    this.enterGameView();
    this.applyServerSeats(m);
    this.score = [m.score?.[this.mySeat] ?? 0, m.score?.[this.mySeat ^ 1] ?? 0];
    this.pos = this.fromServer(m.pos);
    this.turn = null;
    this.board.sync(this.pos);
    this.board.clearMarks();
    this.hideButtons();
    this.onlineOver = m.phase === 'over';
    this.side = this.ls(m.turn);
    this.setActive(this.side);
    this.setTimer(this.side, m.ms, m.total);
    platform.gameplayStart();
    if (m.phase === 'roll') {
      this.dice.hide();
      this.rollPhase();
    } else if (m.phase === 'move' && Array.isArray(m.dice)) {
      const [a, b] = m.dice;
      this.dice.roll(this.side, a, b);
      if (this.side === 0) {
        this.turn = new Turn(this.pos, 0, a, b);
        this.hitLog = [];
        this.phase = 'move';
        this.refreshMarks();
      } else this.phase = 'opp';
    } else if (m.phase === 'over') {
      this.phase = 'over';
    }
  }

  private async netStart(m: Msg) {
    this.mySeat = (m.you & 1) as Side;
    closeSheet();
    platform.hideInviteButton();
    // Tisch ist voll: niemand kann mehr dazukommen
    if (this.room) platform.updateRoom({ roomId: this.room, isJoinable: false });
    this.mode = 'online';
    this.char = null;
    this.onlineOver = false;
    this.rematchAsked = false;
    const gid = ++this.gid;
    this.enterGameView();
    this.applyServerSeats(m);
    this.score = [m.score?.[this.mySeat] ?? 0, m.score?.[this.mySeat ^ 1] ?? 0];
    this.pos = this.fromServer(m.pos);
    this.turn = null;
    this.board.sync(this.pos);
    this.board.clearMarks();
    this.dice.hide();
    this.hideButtons();
    this.phase = 'opening';
    this.setActive(null);
    this.funnel.hit('play');
    this.funnel.hit('on1');
    platform.gameplayStart();
    audio.turn();
    toast(this.seats[1].bot ? `Matched with ${this.seats[1].name}` : `${this.seats[1].name} sat down`, 1500);
    await wait(900);
    if (gid !== this.gid) return;
    const myDie = m.opening[this.mySeat], opDie = m.opening[this.mySeat ^ 1];
    audio.shake();
    await this.dice.rollOpening(myDie, opDie);
    if (gid !== this.gid) return;
    const first = this.ls(m.turn);
    toast(first === 0 ? 'You go first' : `${this.seats[1].name} goes first`, 1200);
    await wait(800);
    if (gid !== this.gid) return;
    this.dice.gather(first);
    await wait(450);
    if (gid !== this.gid) return;
    this.side = first;
    this.setActive(first);
    this.setTimer(first, m.ms, m.total);
    const [a, b] = m.dice;
    if (first === 0) {
      this.turn = new Turn(this.pos, 0, a, b);
      this.hitLog = [];
      this.phase = 'move';
      this.updateDiceUsed();
      this.refreshMarks();
    } else {
      this.turn = new Turn(this.pos, 1, a, b);
      this.phase = 'opp';
    }
  }

  private async netDice(m: Msg) {
    const s = this.ls(m.side);
    const [a, b] = m.dice;
    this.side = s;
    this.setActive(s);
    const gid = this.gid;
    $('rollBtn').classList.add('hidden');
    audio.shake();
    await this.dice.roll(s, a, b);
    if (gid !== this.gid) return;
    this.setTimer(s, m.ms, m.total);
    this.turn = new Turn(this.pos, s, a, b);
    this.hitLog = [];
    this.updateDiceUsed();
    if (m.pass || this.turn.needed === 0) {
      this.dice.setUsed(1, 1);
      toast(s === 0 ? 'No legal moves' : `${this.seats[1].name} can't move`, 1500);
      this.phase = 'opp';
      this.turn = null;
      return;
    }
    if (s === 0) {
      this.phase = 'move';
      if (a === b) toast('Doubles!', 1000);
      this.refreshMarks();
    } else this.phase = 'opp';
  }

  private async netPlayed(m: Msg) {
    const s = this.ls(m.side);
    const serverPos = this.fromServer(m.pos);
    const gid = this.gid;
    if (s === 1) {
      const scratch = clone(this.pos);
      const moves: Move[] = Array.isArray(m.moves) ? m.moves : [];
      for (const mv of moves) {
        const h = hits(scratch, 1, mv);
        apply(scratch, 1, mv);
        if (this.turn && this.turn.side === 1) this.turn.play(mv);
        this.updateDiceUsed();
        await this.board.move(1, mv, h, true);
        if (gid !== this.gid) return;
        this.updateCards();
        await wait(90);
      }
      this.pos = serverPos;
      if (key(scratch) !== key(serverPos)) this.board.sync(this.pos);
    } else {
      // eigener Zug kam zurück; oder der Server hat wegen Zeitablauf für uns gezogen
      const mine = this.turn && (this.phase === 'move' || this.phase === 'confirm' || this.phase === 'anim');
      if (mine) {
        clearTimeout(this.confirmT);
        toast("Time's up! Auto-move played.", 1800);
      }
      const before = key(this.pos);
      this.pos = serverPos;
      if (mine || before !== key(serverPos)) this.board.sync(this.pos);
    }
    this.turn = null;
    this.board.clearMarks();
    this.hideButtons();
    this.updateCards();
    if (m.over) return;
    if (typeof m.turn === 'number') {
      this.side = this.ls(m.turn);
      this.setTimer(this.side, m.ms, m.total);
      this.rollPhase();
    }
  }

  private netOver(m: Msg) {
    this.phase = 'over';
    this.onlineOver = true;
    this.turn = null;
    this.board.clearMarks();
    this.hideButtons();
    this.setActive(null);
    this.setTimer(null, 0);
    platform.gameplayStop();
    this.sessionGames++;
    const w = this.ls(m.winner);
    const win = w === 0;
    const value = (m.value ?? 1) as 1 | 2 | 3;
    this.score = [m.score?.[this.mySeat] ?? this.score[0], m.score?.[this.mySeat ^ 1] ?? this.score[1]];
    this.save.games++;
    this.save.onGames++;
    if (win) {
      this.save.onWins++;
      this.save.wins++;
      platform.happytime();
    }
    const info: ResultInfo = { win, winner: w, value, coins: win ? 40 * value : 10, reason: m.reason };
    if (Array.isArray(m.ratings) && typeof m.ratings[this.mySeat] === 'number') {
      info.rating = m.ratings[this.mySeat];
      info.ratingDelta = m.delta?.[this.mySeat] ?? 0;
      this.save.rating = info.rating!;
    }
    info.goalBonus = this.countToday();
    this.save.tutDone = true;
    this.persist();
    if (win) audio.win();
    else audio.lose();
    this.funnel.hit('g1');
    if (this.save.games >= 3) this.funnel.hit('g3');
    setTimeout(() => {
      if (this.mode === 'online') screens.result(this, info);
    }, m.reason === 'normal' ? 1300 : 300);
  }

  sendEmote(i: number) {
    $('emotes').classList.add('hidden');
    if (performance.now() - this.lastEmote < 2500) return;
    this.lastEmote = performance.now();
    this.sock?.send({ t: 'emote', id: i });
    bubble('bubbleMe', EMOTES[i]);
    audio.pop();
  }

  // ------------------------------------------------------------------ Start
  boot() {
    $('boot').classList.add('gone');
    setTimeout(() => $('boot').remove(), 600);
    const code = platform.inviteParam('room');
    if (code) {
      this.enterMenu();
      this.joinFriend(code);
      return;
    }
    if (platform.instantMultiplayer) {
      this.enterMenu();
      this.createFriendRoom();
      return;
    }
    if (!this.save.tutDone && this.save.games === 0 && !this.save.lessonDone) {
      // ganz neu: sofort das kurze Tutorial gegen Pip, danach die Wahl (online, weiter gegen Pip, Freund, Menü)
      this.stage.setView('menu', true);
      this.startLesson();
      const unlock = () => {
        audio.unlock();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
      return;
    }
    this.enterMenu();
  }
}
