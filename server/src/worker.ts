// Server für Backgammon Lodge (Cloudflare Worker + Durable Objects + D1):
//   GET  /ws/queue?pid&token        -> WebSocket in die Warteschlange (Lobby)
//   GET  /ws/room/<id>?pid&token     -> WebSocket an einen Tisch (Room)
//   POST /room                       -> privaten Tisch anlegen { code }
//   GET  /top?board=rating|week&pid  -> Rangliste { top, me }
//   POST /me { pid, token }          -> eigene Wertung
//   POST /event { ev }               -> Trichter-Zähler (einmal je Gerät)
//   GET  /stats (Header x-stats-key) -> Zahlen für die Statistik-Seite
import { type Env, json, CORS, identify, ipLimit, sha, dayKey, weekKey, randId, HOUR_MS } from './shared.ts';

export { Room } from './room.ts';
export { Lobby } from './lobby.ts';

// Trichter-Schritte (je Gerät einmal):
//   open/play/tut/g1/g3/g10/win1/t5/t15/t30/back  Grundschritte
//   q1 erste Online-Suche, on1 erstes Online-Spiel, local Spiel zu zweit an einem Gerät
//   frn Freundestisch angelegt, frj Freundestisch beigetreten
//   lad3/lad5/lad8 Gegner 3/5/8 der Leiter erreicht, champ letzten Gegner besiegt
//   shop1 erster Kauf, ad1 erste Belohnungs-Werbung, daily erster Tagesbonus, streak3 drei Tage in Folge
//   tuts/tutx/tutd Lern-Runde gestartet/übersprungen/fertig, c_on/c_ai/c_fr/c_menu Wahl danach
const EVENTS = new Set([
  'open', 'play', 'tut', 'g1', 'g3', 'g10', 'win1', 'on1', 't5', 't15', 't30', 'back',
  'q1', 'local', 'frn', 'frj', 'lad3', 'lad5', 'lad8', 'champ', 'shop1', 'ad1', 'daily', 'streak3',
  'tuts', 'tutx', 'tutd', 'c_on', 'c_ai', 'c_fr', 'c_menu',
]);
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function ws(req: Request, env: Env, url: URL): Promise<Response> {
  if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'expected websocket' }, 426);
  const who = await identify(env, url.searchParams.get('pid'), url.searchParams.get('token'));
  if (!who) return json({ error: 'auth' }, 401);
  const h = new Headers(req.headers);
  h.set('x-who', JSON.stringify(who));
  const fwd = new Request(req, { headers: h });
  if (url.pathname === '/ws/queue') {
    if (await ipLimit(env, req, 'q', 120)) return json({ error: 'slow down' }, 429);
    return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(fwd);
  }
  const id = decodeURIComponent(url.pathname.slice('/ws/room/'.length));
  if (!/^(m|b)-[a-z0-9]{12}$/.test(id) && !/^p-[A-Z0-9]{5}$/.test(id)) return json({ error: 'room' }, 404);
  return env.ROOM.get(env.ROOM.idFromName(id)).fetch(fwd);
}

async function createRoom(req: Request, env: Env) {
  if (await ipLimit(env, req, 'r', 30)) return json({ error: 'slow down' }, 429);
  for (let i = 0; i < 5; i++) {
    const code = randId(5, CODE_ABC);
    const id = 'p-' + code;
    const r = await env.ROOM.get(env.ROOM.idFromName(id)).fetch('https://room/private', { method: 'POST', body: JSON.stringify({ id, code }) });
    if (r.ok) return json({ code });
  }
  return json({ error: 'busy' }, 503);
}

async function top(env: Env, url: URL) {
  const board = url.searchParams.get('board') === 'week' ? 'week' : 'rating';
  const pidRaw = url.searchParams.get('pid') || '';
  const now = Date.now();
  const wk = weekKey(now);
  const rows =
    board === 'rating'
      ? await env.DB.prepare('SELECT name, rating AS score, pub, games FROM players WHERE games > 0 ORDER BY rating DESC, games DESC LIMIT 20').all<{ name: string; score: number; pub: string; games: number }>()
      : await env.DB.prepare('SELECT name, week_wins AS score, pub, games FROM players WHERE week = ?1 AND week_wins > 0 ORDER BY week_wins DESC, rating DESC LIMIT 20').bind(wk).all<{ name: string; score: number; pub: string; games: number }>();
  let me: { rank: number; score: number; name: string } | null = null;
  if (/^g:[a-z0-9]{12,32}$/.test(pidRaw) || /^cg:/.test(pidRaw)) {
    // nur über die Gast-Kennung (CrazyGames-Konten: über /me)
    const p = await env.DB.prepare('SELECT name, rating, games, week, week_wins FROM players WHERE pid = ?1').bind(pidRaw).first<{ name: string; rating: number; games: number; week: string; week_wins: number }>();
    if (p && p.games > 0) {
      if (board === 'rating') {
        const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE games > 0 AND rating > ?1').bind(p.rating).first<{ n: number }>();
        me = { rank: (c?.n ?? 0) + 1, score: p.rating, name: p.name };
      } else if (p.week === wk && p.week_wins > 0) {
        const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE week = ?1 AND week_wins > ?2').bind(wk, p.week_wins).first<{ n: number }>();
        me = { rank: (c?.n ?? 0) + 1, score: p.week_wins, name: p.name };
      }
    }
  }
  return json({ top: rows.results, me, board }, 200, { 'cache-control': 'public, max-age=15' });
}

async function meInfo(req: Request, env: Env) {
  let b: { pid?: unknown; token?: unknown };
  try {
    b = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const who = await identify(env, typeof b.pid === 'string' ? b.pid : null, typeof b.token === 'string' ? b.token : null, false);
  if (!who) return json({ error: 'auth' }, 401);
  return json({ rating: who.rating, name: who.name, games: who.games });
}

async function event(req: Request, env: Env) {
  let body: { ev?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const ev = typeof body.ev === 'string' ? body.ev : '';
  if (!EVENTS.has(ev)) return json({ error: 'ev' }, 422);
  if (await ipLimit(env, req, 'ev', 60)) return json({ error: 'slow down' }, 429);
  const now = Date.now();
  const stmts = [env.DB.prepare('INSERT INTO funnel (day, ev, n) VALUES (?1, ?2, 1) ON CONFLICT(day, ev) DO UPDATE SET n = n + 1').bind(dayKey(now), ev)];
  // neue Geräte auch je Stunde (für "heute gegen gestern" auf der Statistik-Seite)
  if (ev === 'open') stmts.push(env.DB.prepare('INSERT INTO hourly (h, opens) VALUES (?1, 1) ON CONFLICT(h) DO UPDATE SET opens = opens + 1').bind(Math.floor(now / HOUR_MS)));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

async function keyOk(given: string, want: string | undefined) {
  if (!want) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(want))]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function stats(req: Request, env: Env) {
  if (!(await keyOk(req.headers.get('x-stats-key') || '', env.STATS_KEY))) return json({ error: 'forbidden' }, 403);
  const now = Date.now(), hour = Math.floor(now / HOUR_MS);
  const day0 = Math.floor(now / (24 * HOUR_MS)) - 13;
  const [tot, act, hours, topR, recent, kinds, queue, days, loyal] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS players, COALESCE(SUM(pid LIKE 'cg:%'), 0) AS cg, COALESCE(SUM(games), 0) AS games, COALESCE(MAX(rating), 1200) AS max_rating FROM players`),
    env.DB.prepare(
      `SELECT COALESCE(SUM(last_ts > ?1), 0) AS h1, COALESCE(SUM(last_ts > ?2), 0) AS h24, COALESCE(SUM(last_ts > ?3), 0) AS d7,
              COALESCE(SUM(first_ts > ?2), 0) AS new24, COALESCE(SUM(first_ts > ?3), 0) AS new7 FROM players`,
    ).bind(now - HOUR_MS, now - 24 * HOUR_MS, now - 168 * HOUR_MS),
    env.DB.prepare('SELECT h, games, bot_games, newp, opens FROM hourly WHERE h > ?1 ORDER BY h').bind(hour - 24 * 31),
    env.DB.prepare(`SELECT name, rating AS score, games, wins, last_ts, first_ts, pid LIKE 'cg:%' AS cg FROM players WHERE games > 0 ORDER BY rating DESC LIMIT 10`),
    env.DB.prepare(`SELECT name, rating AS score, games, wins, last_ts, first_ts, pid LIKE 'cg:%' AS cg FROM players ORDER BY last_ts DESC LIMIT 25`),
    env.DB.prepare(`SELECT kind, COUNT(*) AS n, AVG(turns) AS turns, SUM(reason = 'normal') AS normal, SUM(reason = 'resign') AS resign, SUM(reason = 'timeout') AS timeout, SUM(reason = 'left') AS left_, SUM(value > 1) AS gammons FROM games WHERE ts > ?1 GROUP BY kind`).bind(now - 7 * 24 * HOUR_MS),
    env.DB.prepare('SELECT h, human, human_ms, bot, gaveup, gaveup_ms FROM queue WHERE h > ?1 ORDER BY h').bind(hour - 24 * 31),
    // Partien je Tag (UTC) und Art, 14 Tage
    env.DB.prepare(`SELECT ts / 86400000 AS d, kind, COUNT(*) AS n FROM games WHERE ts >= ?1 GROUP BY d, kind ORDER BY d`).bind(day0 * 24 * HOUR_MS),
    // wie viele bleiben online dabei
    env.DB.prepare(`SELECT COALESCE(SUM(games >= 1), 0) AS g1, COALESCE(SUM(games >= 2), 0) AS g2, COALESCE(SUM(games >= 5), 0) AS g5, COALESCE(SUM(games >= 10), 0) AS g10, COALESCE(SUM(games >= 25), 0) AS g25 FROM players`),
  ]);
  const funnel = await env.DB.prepare('SELECT day, ev, n FROM funnel WHERE day >= ?1 ORDER BY day').bind(dayKey(now - 31 * 24 * HOUR_MS)).all();
  return json({ game: 'backgammon-lodge', now, totals: tot.results[0], active: act.results[0], hours: hours.results, top: topR.results, recent: recent.results, kinds: kinds.results, queue: queue.results, days: days.results, loyal: loyal.results[0], funnel: funnel.results }, 200, { 'cache-control': 'no-store' });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      if (url.pathname === '/ws/queue' || url.pathname.startsWith('/ws/room/')) return await ws(req, env, url);
      if (req.method === 'POST' && url.pathname === '/room') return await createRoom(req, env);
      if (req.method === 'GET' && url.pathname === '/top') return await top(env, url);
      if (req.method === 'POST' && url.pathname === '/me') return await meInfo(req, env);
      if (req.method === 'POST' && url.pathname === '/event') return await event(req, env);
      if (req.method === 'GET' && url.pathname === '/stats') return await stats(req, env);
      if (url.pathname === '/') return json({ ok: true, game: 'backgammon-lodge' });
      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  },
};

// nur damit der Bundler nichts wegwirft
void sha;
