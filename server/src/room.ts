// Ein Tisch (Durable Object): würfelt selbst, prüft jeden Zug mit denselben Regeln wie das Spiel,
// zählt die Zeit, spielt für Lodge-Bots und trägt die Elo-Wertung ein. WebSockets mit Ruhezustand.
import { DurableObject } from 'cloudflare:workers';
import { type Pos, type Move, type Side, initial, Turn, validatePlay, winner, winValue, legalPlays } from '../../src/core/rules.ts';
import { choosePlay } from '../../src/core/ai.ts';
import { type Env, type Who, die, rnd, json, HOUR_MS, weekKey } from './shared.ts';

const ROLL_MS = 25_000;
const MOVE_MS = 60_000;
/** so lange darf man weg sein, bevor die Partie verloren ist */
const AWAY_MS = 60_000;
const MAX_TIMEOUTS = 3;
const START_WAIT_MS = 15_000;
const PRIVATE_TTL = 30 * 60_000;
const IDLE_CLEANUP = 10 * 60_000;

interface Seat extends Who {
  bot?: number;
  avatar?: string;
  connected: boolean;
  timeouts: number;
  awaySince: number;
}

interface Result {
  winner: Side;
  value: number;
  reason: string;
  ratings: number[];
  delta: number[];
}

interface State {
  id: string;
  kind: 'public' | 'private' | 'bot';
  code?: string;
  created: number;
  expect: string[];
  seats: (Seat | null)[];
  phase: 'waiting' | 'roll' | 'move' | 'over';
  pos: Pos;
  turn: Side;
  dice: [number, number] | null;
  opening: [number, number] | null;
  deadline: number;
  game: number;
  score: [number, number];
  turns: number;
  rematch: [boolean, boolean];
  result: Result | null;
  botAt: number;
  lastActive: number;
}

type Out = Record<string, unknown> & { t: string };

export class Room extends DurableObject<Env> {
  private s: State | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<State>('s')) ?? null;
    });
  }

  private async save() {
    if (this.s) await this.ctx.storage.put('s', this.s);
    await this.schedule();
  }

  // ------------------------------------------------------------------ Einrichtung (vom Worker/Lobby)
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      const b = (await req.json()) as { id: string; kind: 'public' | 'bot'; players: Who[]; bot?: { level: number; name: string; avatar: string; rating: number } };
      const seats: Seat[] = b.players.map((p) => ({ ...p, connected: false, timeouts: 0, awaySince: 0 }));
      if (b.kind === 'bot' && b.bot) {
        const botSeat: Seat = { pid: 'bot', pub: 'bot', name: b.bot.name, rating: b.bot.rating, games: 99, bot: b.bot.level, avatar: b.bot.avatar, connected: true, timeouts: 0, awaySince: 0 };
        // zufällige Sitzordnung
        if (rnd() < 0.5) seats.push(botSeat);
        else seats.unshift(botSeat);
      } else if (rnd() < 0.5) seats.reverse();
      this.s = this.fresh(b.id, b.kind);
      this.s.seats = seats;
      this.s.expect = seats.filter((x) => !x.bot).map((x) => x.pid);
      await this.save();
      return json({ ok: true });
    }
    if (url.pathname === '/private' && req.method === 'POST') {
      const b = (await req.json()) as { id: string; code: string };
      if (this.s) return json({ error: 'taken' }, 409);
      this.s = this.fresh(b.id, 'private');
      this.s.code = b.code;
      this.s.seats = [null, null];
      await this.save();
      return json({ ok: true });
    }
    if (req.headers.get('upgrade') === 'websocket') return this.join(req);
    return json({ error: 'not found' }, 404);
  }

  private fresh(id: string, kind: State['kind']): State {
    const now = Date.now();
    return {
      id, kind, created: now, expect: [], seats: [], phase: 'waiting', pos: initial(), turn: 0, dice: null, opening: null,
      deadline: 0, game: 0, score: [0, 0], turns: 0, rematch: [false, false], result: null, botAt: 0, lastActive: now,
    };
  }

  private join(req: Request): Response {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const s = this.s;
    let who: Who;
    try {
      who = JSON.parse(req.headers.get('x-who') || '');
    } catch {
      server.send(JSON.stringify({ t: 'err', code: 'auth' }));
      server.close(4001, 'auth');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!s) {
      server.send(JSON.stringify({ t: 'err', code: 'gone' }));
      server.close(4004, 'gone');
      return new Response(null, { status: 101, webSocket: client });
    }
    let seat = s.seats.findIndex((x) => x && x.pid === who.pid);
    if (seat < 0 && s.kind === 'private' && s.phase === 'waiting') {
      seat = s.seats.findIndex((x) => !x);
      if (seat >= 0) s.seats[seat] = { ...who, connected: false, timeouts: 0, awaySince: 0, avatar: seat === 0 ? 'guest' : 'guest2' };
    }
    if (seat < 0) {
      server.send(JSON.stringify({ t: 'err', code: 'full' }));
      server.close(4003, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    // alte Verbindung desselben Spielers schließen
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { seat: number } | null;
      if (ws !== server && a && a.seat === seat) {
        ws.serializeAttachment({ seat: -1 });
        try { ws.close(4000, 'replaced'); } catch { /* egal */ }
      }
    }
    server.serializeAttachment({ seat });
    const st = s.seats[seat]!;
    const wasAway = !st.connected && s.phase !== 'waiting';
    st.connected = true;
    st.awaySince = 0;
    st.name = who.name;
    if (s.phase === 'waiting') st.rating = who.rating;
    s.lastActive = Date.now();
    this.ctx.waitUntil(this.afterJoin(server, seat, wasAway));
    return new Response(null, { status: 101, webSocket: client });
  }

  private async afterJoin(ws: WebSocket, seat: number, wasAway: boolean) {
    const s = this.s!;
    if (wasAway) this.broadcast({ t: 'presence', side: seat, connected: true }, seat);
    const ready = s.seats.length === 2 && s.seats.every((x) => x && (x.bot || x.connected));
    if (s.phase === 'waiting' && ready) {
      if (s.kind === 'private') this.broadcast({ t: 'joined' }, seat);
      this.startGame();
    } else {
      this.sendTo(ws, this.syncMsg(seat));
    }
    await this.save();
  }

  // ------------------------------------------------------------------ Nachrichten
  private seatOf(ws: WebSocket): number {
    const a = ws.deserializeAttachment() as { seat: number } | null;
    return a ? a.seat : -1;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.s;
    if (!s || typeof raw !== 'string' || raw.length > 4000) return;
    let m: { t?: string; moves?: Move[]; id?: number };
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const seat = this.seatOf(ws);
    if (m.t === 'ping') return this.sendTo(ws, { t: 'pong' });
    if (seat < 0 || seat > 1) return;
    s.lastActive = Date.now();
    switch (m.t) {
      case 'roll':
        if (s.phase === 'roll' && s.turn === seat) {
          s.seats[seat]!.timeouts = 0;
          this.doRoll();
          await this.save();
        }
        return;
      case 'play':
        if (s.phase === 'move' && s.turn === seat && s.dice) {
          const np = validatePlay(s.pos, seat as Side, s.dice[0], s.dice[1], m.moves as Move[]);
          if (!np) {
            this.sendTo(ws, { t: 'err', msg: 'Move not allowed' });
            this.sendTo(ws, this.syncMsg(seat));
            return;
          }
          s.seats[seat]!.timeouts = 0;
          await this.applyPlay(seat as Side, m.moves as Move[], np);
          await this.save();
        }
        return;
      case 'resign':
        if (s.phase === 'roll' || s.phase === 'move') {
          await this.finish((seat ^ 1) as Side, 1, 'resign');
          await this.save();
        }
        return;
      case 'rematch':
        if (s.phase === 'over' && s.seats.every((x) => x && (x.bot || x.connected))) {
          s.rematch[seat] = true;
          this.broadcast({ t: 'rematch', side: seat }, seat);
          const other = s.seats[seat ^ 1];
          if (other?.bot) s.botAt = Date.now() + 1200 + rnd() * 1500;
          if (s.rematch[0] && s.rematch[1]) this.startGame();
          await this.save();
        }
        return;
      case 'emote':
        if (typeof m.id === 'number' && m.id >= 0 && m.id < 8) this.broadcast({ t: 'emote', side: seat, id: m.id }, seat);
        return;
    }
  }

  async webSocketClose(ws: WebSocket) {
    await this.gone(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.gone(ws);
  }

  private async gone(ws: WebSocket) {
    const s = this.s;
    const seat = this.seatOf(ws);
    ws.serializeAttachment({ seat: -1 });
    if (!s || seat < 0) return;
    // noch eine andere offene Verbindung für diesen Platz?
    const still = this.ctx.getWebSockets().some((w) => w !== ws && this.seatOf(w) === seat);
    if (still) return;
    const st = s.seats[seat];
    if (!st) return;
    st.connected = false;
    st.awaySince = Date.now();
    if (s.phase === 'over') {
      s.rematch = [false, false];
      this.broadcast({ t: 'left', side: seat }, seat);
    } else if (s.phase === 'waiting' && s.kind === 'private') {
      s.seats[seat] = null;
    } else this.broadcast({ t: 'presence', side: seat, connected: false }, seat);
    await this.save();
  }

  // ------------------------------------------------------------------ Spielablauf
  private startGame() {
    const s = this.s!;
    let a = die(), b = die();
    while (a === b) {
      a = die();
      b = die();
    }
    s.pos = initial();
    s.opening = [a, b];
    s.turn = a > b ? 0 : 1;
    s.dice = [Math.max(a, b), Math.min(a, b)];
    s.phase = 'move';
    s.game++;
    s.turns = 0;
    s.rematch = [false, false];
    s.result = null;
    // etwas Zeit für die Eröffnungs-Animation
    s.deadline = Date.now() + MOVE_MS + 4000;
    for (const x of s.seats) if (x) x.timeouts = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const seat = this.seatOf(ws);
      if (seat < 0) continue;
      this.sendTo(ws, { t: 'start', you: seat, seats: this.seatsOut(), pos: s.pos, opening: s.opening, turn: s.turn, dice: s.dice, game: s.game, score: s.score, ms: s.deadline - Date.now(), total: MOVE_MS });
    }
    if (s.seats[s.turn]?.bot) s.botAt = Date.now() + 3800 + rnd() * 800;
  }

  private doRoll() {
    const s = this.s!;
    const a = die(), b = die();
    s.dice = [a, b];
    const t = new Turn(s.pos, s.turn, a, b);
    if (t.needed === 0) {
      this.broadcast({ t: 'dice', side: s.turn, dice: s.dice, pass: true });
      s.turn = (s.turn ^ 1) as Side;
      s.phase = 'roll';
      s.dice = null;
      s.deadline = Date.now() + ROLL_MS + 2000;
      this.broadcast({ t: 'turn', turn: s.turn, ms: s.deadline - Date.now(), total: ROLL_MS });
      if (s.seats[s.turn]?.bot) s.botAt = Date.now() + 2600 + rnd() * 700;
      return;
    }
    s.phase = 'move';
    s.deadline = Date.now() + MOVE_MS;
    this.broadcast({ t: 'dice', side: s.turn, dice: s.dice, ms: MOVE_MS, total: MOVE_MS });
    if (s.seats[s.turn]?.bot) s.botAt = Date.now() + 1900 + rnd() * 1300;
  }

  private async applyPlay(seat: Side, moves: Move[], np: Pos) {
    const s = this.s!;
    s.pos = np;
    s.turns++;
    const w = winner(np);
    if (w !== null) {
      this.broadcast({ t: 'played', side: seat, moves, pos: s.pos, over: true });
      await this.finish(w, winValue(np, w), 'normal');
      return;
    }
    s.turn = (seat ^ 1) as Side;
    s.phase = 'roll';
    s.dice = null;
    s.deadline = Date.now() + ROLL_MS;
    this.broadcast({ t: 'played', side: seat, moves, pos: s.pos, turn: s.turn, ms: ROLL_MS, total: ROLL_MS });
    if (s.seats[s.turn]?.bot) s.botAt = Date.now() + 900 + moves.length * 380 + rnd() * 600;
  }

  /** Zeit abgelaufen oder Bot am Zug: würfeln und/oder ziehen */
  private async autoAct(forBot: boolean) {
    const s = this.s!;
    const seat = s.turn;
    const st = s.seats[seat]!;
    if (!forBot) {
      st.timeouts++;
      if (st.timeouts >= MAX_TIMEOUTS) {
        await this.finish((seat ^ 1) as Side, 1, 'timeout');
        return;
      }
    }
    if (s.phase === 'roll') {
      this.doRoll();
      // Mensch ohne Zeit: gleich auch ziehen
      if (!forBot && (s.phase as string) === "move") await this.autoAct(true);
      return;
    }
    if (s.phase === 'move' && s.dice) {
      const level = forBot && st.bot ? st.bot : 3;
      let moves: Move[];
      try {
        moves = choosePlay(s.pos, seat, s.dice[0], s.dice[1], level, rnd);
      } catch {
        moves = legalPlays(s.pos, seat, s.dice[0], s.dice[1])[0].moves;
      }
      const np = validatePlay(s.pos, seat, s.dice[0], s.dice[1], moves);
      if (!np) {
        const pl = legalPlays(s.pos, seat, s.dice[0], s.dice[1])[0];
        await this.applyPlay(seat, pl.moves, pl.pos);
      } else await this.applyPlay(seat, moves, np);
    }
  }

  private async finish(w: Side, value: number, reason: string) {
    const s = this.s!;
    s.phase = 'over';
    s.dice = null;
    s.deadline = 0;
    s.botAt = 0;
    s.score[w]++;
    const ratings = s.seats.map((x) => x?.rating ?? 1200);
    const delta = [0, 0];
    const [a, b] = s.seats as Seat[];
    const human = (x: Seat) => !x.bot;
    // Elo: Mensch gegen Mensch voll, gegen Bots halb so stark, private Tische zählen nicht
    if (s.kind !== 'private' && a && b) {
      const ea = 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400));
      const k = (x: Seat) => (s.kind === 'bot' ? 16 : x.games < 10 ? 40 : 24);
      const sa = w === 0 ? 1 : 0;
      if (human(a)) delta[0] = Math.round(k(a) * (sa - ea));
      if (human(b)) delta[1] = Math.round(k(b) * (1 - sa - (1 - ea)));
      ratings[0] = a.rating + delta[0];
      ratings[1] = b.rating + delta[1];
    }
    s.result = { winner: w, value, reason, ratings, delta };
    this.broadcast({ t: 'over', winner: w, value, reason, ratings, delta, score: s.score });
    // Datenbank
    const now = Date.now();
    const wk = weekKey(now);
    const stmts: D1PreparedStatement[] = [];
    s.seats.forEach((x, i) => {
      if (!x || x.bot) return;
      if (s.kind === 'private') return;
      x.rating = ratings[i];
      x.games++;
      const won = i === w ? 1 : 0;
      stmts.push(
        this.env.DB.prepare(
          `UPDATE players SET rating = ?2, games = games + 1, wins = wins + ?3, gammons = gammons + ?4,
             week_wins = CASE WHEN week = ?5 THEN week_wins + ?3 ELSE ?3 END, week = ?5, last_ts = ?6 WHERE pid = ?1`,
        ).bind(x.pid, ratings[i], won, won && value > 1 ? 1 : 0, wk, now),
      );
    });
    stmts.push(
      this.env.DB.prepare('INSERT INTO games (ts, kind, p0, p1, winner, value, reason, turns) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(
        now, s.kind, a?.pid ?? '', b?.pid ?? '', w, value, reason, s.turns,
      ),
    );
    const bot = s.kind === 'bot' ? 1 : 0;
    stmts.push(
      this.env.DB.prepare('INSERT INTO hourly (h, games, bot_games) VALUES (?1, ?2, ?3) ON CONFLICT(h) DO UPDATE SET games = games + ?2, bot_games = bot_games + ?3').bind(
        Math.floor(now / HOUR_MS), 1 - bot, bot,
      ),
    );
    try {
      await this.env.DB.batch(stmts);
    } catch (e) {
      console.error('db', e);
    }
  }

  // ------------------------------------------------------------------ Zeitgeber
  private async schedule() {
    const s = this.s;
    if (!s) return;
    const times: number[] = [];
    const now = Date.now();
    if (s.phase === 'roll' || s.phase === 'move') {
      const cur = s.seats[s.turn];
      if (cur?.bot && s.botAt) times.push(s.botAt);
      else if (s.deadline) times.push(s.deadline);
      for (const x of s.seats) if (x && !x.bot && !x.connected && x.awaySince) times.push(x.awaySince + AWAY_MS);
    }
    if (s.phase === 'over' && s.botAt) times.push(s.botAt);
    if (s.phase === 'waiting') times.push(s.created + (s.kind === 'private' ? PRIVATE_TTL : START_WAIT_MS));
    if (s.phase === 'over') times.push(s.lastActive + IDLE_CLEANUP);
    if (!times.length) return;
    await this.ctx.storage.setAlarm(Math.max(now + 50, Math.min(...times)));
  }

  async alarm() {
    const s = this.s;
    if (!s) return;
    const now = Date.now();
    if (s.phase === 'waiting') {
      if (now >= s.created + (s.kind === 'private' ? PRIVATE_TTL : START_WAIT_MS)) {
        this.broadcast({ t: 'err', code: 'gone' });
        for (const ws of this.ctx.getWebSockets()) try { ws.close(4004, 'gone'); } catch { /* egal */ }
        await this.wipe();
        return;
      }
    } else if (s.phase === 'roll' || s.phase === 'move') {
      // zu lange weg: verloren
      const away = s.seats.findIndex((x) => x && !x.bot && !x.connected && x.awaySince && now >= x.awaySince + AWAY_MS);
      if (away >= 0) {
        await this.finish((away ^ 1) as Side, 1, 'left');
      } else {
        const cur = s.seats[s.turn];
        if (cur?.bot && s.botAt && now >= s.botAt - 30) {
          s.botAt = 0;
          await this.autoAct(true);
        } else if (!cur?.bot && s.deadline && now >= s.deadline - 30) {
          await this.autoAct(false);
        }
      }
    } else if (s.phase === 'over') {
      if (s.botAt && now >= s.botAt - 30) {
        s.botAt = 0;
        const bi = s.seats.findIndex((x) => x?.bot);
        if (bi >= 0 && s.rematch[bi ^ 1]) {
          s.rematch[bi] = true;
          this.broadcast({ t: 'rematch', side: bi });
          this.startGame();
        }
      } else if (now >= s.lastActive + IDLE_CLEANUP) {
        for (const ws of this.ctx.getWebSockets()) try { ws.close(1000, 'idle'); } catch { /* egal */ }
        await this.wipe();
        return;
      }
    }
    await this.save();
  }

  private async wipe() {
    this.s = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ------------------------------------------------------------------ Senden
  private seatsOut() {
    return this.s!.seats.map((x) => (x ? { name: x.name, rating: x.rating, bot: !!x.bot, avatar: x.avatar, connected: x.bot ? true : x.connected } : null));
  }

  private syncMsg(seat: number): Out {
    const s = this.s!;
    return {
      t: 'sync', you: seat, phase: s.phase, code: s.code, seats: this.seatsOut(), pos: s.pos, turn: s.turn, dice: s.dice,
      score: s.score, game: s.game, ms: s.deadline ? Math.max(0, s.deadline - Date.now()) : 0, total: s.phase === 'roll' ? ROLL_MS : MOVE_MS, result: s.result,
    };
  }

  private sendTo(ws: WebSocket, m: Out) {
    try {
      ws.send(JSON.stringify(m));
    } catch {
      /* geschlossen */
    }
  }

  private broadcast(m: Out, except = -1) {
    const txt = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) {
      const seat = this.seatOf(ws);
      if (seat < 0 || seat === except) continue;
      try {
        ws.send(txt);
      } catch {
        /* geschlossen */
      }
    }
  }
}
