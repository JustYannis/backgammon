// Warteschlange (ein Durable Object für alle): paart Spieler mit ähnlicher Wertung, das Fenster wird mit
// der Wartezeit größer. Wer zu lange wartet, bekommt einen klar gekennzeichneten Lodge-Bot.
import { DurableObject } from 'cloudflare:workers';
import { type Env, type Who, randId, botFor, HOUR_MS } from './shared.ts';

const BOT_AFTER_MS = 10_000;
const TICK_MS = 2_000;

interface Att {
  who: Who;
  since: number;
  done?: boolean;
}

export class Lobby extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 400 });
    let who: Who;
    try {
      who = JSON.parse(req.headers.get('x-who') || '');
    } catch {
      return new Response('auth', { status: 401 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    // derselbe Spieler zweimal in der Schlange: alte Verbindung raus
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Att | null;
      if (a && !a.done && a.who.pid === who.pid) {
        a.done = true;
        ws.serializeAttachment(a);
        try { ws.close(4000, 'replaced'); } catch { /* egal */ }
      }
    }
    server.serializeAttachment({ who, since: Date.now() } satisfies Att);
    this.ctx.waitUntil(this.tick());
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (raw === '{"t":"ping"}') ws.send('{"t":"pong"}');
  }

  async webSocketClose(ws: WebSocket) {
    const a = ws.deserializeAttachment() as Att | null;
    if (a && !a.done) {
      a.done = true;
      ws.serializeAttachment(a);
      // vor dem Gegner abgebrochen
      await this.log(0, 0, 0, 1, Date.now() - a.since);
    }
  }

  /** Warteschlangen-Statistik der laufenden Stunde (Fehler egal: nur Statistik) */
  private async log(human: number, humanMs: number, bot: number, gaveup: number, gaveupMs: number) {
    try {
      await this.env.DB.prepare(
        `INSERT INTO queue (h, human, human_ms, bot, gaveup, gaveup_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(h) DO UPDATE SET human = human + ?2, human_ms = human_ms + ?3, bot = bot + ?4, gaveup = gaveup + ?5, gaveup_ms = gaveup_ms + ?6`,
      ).bind(Math.floor(Date.now() / HOUR_MS), human, Math.round(humanMs), bot, gaveup, Math.round(gaveupMs)).run();
    } catch (e) {
      console.error('queue log', e);
    }
  }

  async alarm() {
    await this.tick();
  }

  private waiting(): { ws: WebSocket; a: Att }[] {
    const out: { ws: WebSocket; a: Att }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Att | null;
      if (a && !a.done && ws.readyState === WebSocket.OPEN) out.push({ ws, a });
    }
    return out.sort((x, y) => x.a.since - y.a.since);
  }

  private async tick() {
    const now = Date.now();
    let list = this.waiting();
    const used = new Set<WebSocket>();
    const win = (a: Att) => 150 + ((now - a.since) / 1000) * 30;
    for (const x of list) {
      if (used.has(x.ws)) continue;
      let best: { ws: WebSocket; a: Att } | null = null;
      let bestD = Infinity;
      for (const y of list) {
        if (y === x || used.has(y.ws) || y.a.who.pid === x.a.who.pid) continue;
        const d = Math.abs(x.a.who.rating - y.a.who.rating);
        if (d <= win(x.a) && d <= win(y.a) && d < bestD) {
          best = y;
          bestD = d;
        }
      }
      if (best) {
        used.add(x.ws);
        used.add(best.ws);
        await this.makeRoom([x, best], false);
      }
    }
    list = this.waiting();
    for (const x of list) {
      if (now - x.a.since >= BOT_AFTER_MS) await this.makeRoom([x], true);
    }
    list = this.waiting();
    const n = list.length;
    for (const x of list) {
      try {
        x.ws.send(JSON.stringify({ t: 'wait', n }));
      } catch {
        /* geschlossen */
      }
    }
    if (n) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  private async makeRoom(players: { ws: WebSocket; a: Att }[], bot: boolean) {
    const id = (bot ? 'b-' : 'm-') + randId(12);
    const stub = this.env.ROOM.get(this.env.ROOM.idFromName(id));
    const body = { id, kind: bot ? 'bot' : 'public', players: players.map((p) => p.a.who), bot: bot ? botFor(players[0].a.who.rating) : undefined };
    try {
      const r = await stub.fetch('https://room/init', { method: 'POST', body: JSON.stringify(body) });
      if (!r.ok) throw new Error('init ' + r.status);
    } catch (e) {
      console.error('room init', e);
      return;
    }
    const now = Date.now();
    if (bot) await this.log(0, 0, 1, 0, 0);
    else await this.log(2, players.reduce((t, p) => t + (now - p.a.since), 0), 0, 0, 0);
    for (const p of players) {
      p.a.done = true;
      p.ws.serializeAttachment(p.a);
      try {
        p.ws.send(JSON.stringify({ t: 'match', room: id }));
        p.ws.close(1000, 'matched');
      } catch {
        /* geschlossen */
      }
    }
  }
}
