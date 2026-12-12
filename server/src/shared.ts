// Gemeinsames für Worker, Lobby und Räume: Anmeldung (CrazyGames-Nachweis oder Gast), Spieler-Zeilen, Hilfen.

export interface Env {
  DB: D1Database;
  ROOM: DurableObjectNamespace;
  LOBBY: DurableObjectNamespace;
  CG_GAME_ID?: string;
  SALT?: string;
  STATS_KEY?: string;
  CG_JWKS_URL?: string;
}

export interface Who {
  pid: string;
  pub: string;
  name: string;
  rating: number;
  games: number;
}

export const HOUR_MS = 3600_000;
const JWKS_URL = 'https://userportal.crazygames.com/.well-known/jwks.json';

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS, ...extra } });
}

export function dayKey(ts: number) {
  return new Date(ts).toISOString().slice(0, 10);
}

export function weekKey(ts: number) {
  const d = new Date(ts);
  const back = (d.getUTCDay() + 6) % 7;
  return dayKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back));
}

export async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** gleichverteilter Würfel aus kryptografischem Zufall */
export function die(): number {
  const a = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(a);
    if (a[0] < 252) return 1 + (a[0] % 6);
  }
}

export function rnd(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

export function randId(n: number, alphabet = 'abcdefghijkmnpqrstuvwxyz23456789') {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => alphabet[b % alphabet.length]).join('');
}

function b64url(s: string) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

let jwks: { at: number; keys: (JsonWebKey & { kid?: string })[] } | null = null;
async function cgKeys(env: Env, force = false) {
  if (!force && jwks && Date.now() - jwks.at < 6 * HOUR_MS) return jwks.keys;
  const res = await fetch(env.CG_JWKS_URL || JWKS_URL, { cf: { cacheTtl: 3600 } } as RequestInit);
  if (!res.ok) throw new Error('jwks ' + res.status);
  const d = (await res.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  jwks = { at: Date.now(), keys: d.keys };
  return d.keys;
}

interface CgClaims {
  userId: string;
  username: string;
  gameId?: string;
  exp?: number;
}

/** CrazyGames-Anmelde-Nachweis (RS256) prüfen; null, wenn ungültig */
export async function verifyCg(token: string, env: Env): Promise<CgClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let head: { alg?: string; kid?: string }, claims: CgClaims;
  try {
    head = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  } catch {
    return null;
  }
  if (head.alg !== 'RS256') return null;
  const data = new TextEncoder().encode(parts[0] + '.' + parts[1]);
  const sig = b64url(parts[2]);
  let jwk = (await cgKeys(env)).find((k) => !head.kid || k.kid === head.kid);
  if (!jwk) jwk = (await cgKeys(env, true)).find((k) => !head.kid || k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data))) return null;
  if (claims.exp && claims.exp * 1000 < Date.now()) return null;
  if (env.CG_GAME_ID && String(claims.gameId) !== env.CG_GAME_ID) return null;
  if (!claims.userId || !claims.username) return null;
  return claims;
}

export function guestName(pid: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < pid.length; i++) h = Math.imul(h ^ pid.charCodeAt(i), 0x01000193) >>> 0;
  return 'Guest' + (1000 + (h % 9000));
}

/** Wer ist das? Liefert Kennung, Namen und Wertung (legt die Zeile bei Bedarf an) */
export async function identify(env: Env, pidRaw: string | null, token: string | null, create = true): Promise<Who | null> {
  let pid: string, name: string;
  const cg = token ? await verifyCg(token, env).catch(() => null) : null;
  if (cg) {
    pid = 'cg:' + String(cg.userId).slice(0, 64);
    name = String(cg.username).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 24) || 'Player';
  } else {
    if (!pidRaw || !/^g:[a-z0-9]{12,32}$/.test(pidRaw)) return null;
    pid = pidRaw;
    name = guestName(pid);
  }
  const pub = (await sha(pid + '|' + (env.SALT || 'backgammon-lodge'))).slice(0, 12);
  const now = Date.now();
  if (!create) {
    const row = await env.DB.prepare('SELECT name, rating, games FROM players WHERE pid = ?1').bind(pid).first<{ name: string; rating: number; games: number }>();
    return { pid, pub, name, rating: row?.rating ?? 1200, games: row?.games ?? 0 };
  }
  const row = await env.DB.prepare(
    `INSERT INTO players (pid, pub, name, last_ts, first_ts) VALUES (?1, ?2, ?3, ?4, ?4)
     ON CONFLICT(pid) DO UPDATE SET name = ?3, last_ts = ?4
     RETURNING rating, games, first_ts`,
  ).bind(pid, pub, name, now).first<{ rating: number; games: number; first_ts: number }>();
  if (row && row.first_ts === now) {
    await env.DB.prepare('INSERT INTO hourly (h, newp) VALUES (?1, 1) ON CONFLICT(h) DO UPDATE SET newp = newp + 1').bind(Math.floor(now / HOUR_MS)).run();
  }
  return { pid, pub, name, rating: row?.rating ?? 1200, games: row?.games ?? 0 };
}

/** einfache Bremse je IP */
export async function ipLimit(env: Env, req: Request, tag: string, max: number, windowMs = 10 * 60_000) {
  const now = Date.now();
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const k = tag + ':' + (await sha(ip + (env.SALT || ''))).slice(0, 16) + ':' + Math.floor(now / windowMs);
  const hit = await env.DB.prepare('INSERT INTO hits (k, n) VALUES (?1, 1) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(k).first<{ n: number }>();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM hits WHERE k NOT LIKE ?1').bind('%:' + Math.floor(now / windowMs)).run();
  return (hit?.n ?? 0) > max;
}

/** Lodge-Bots: Name, Figur und Stärke je nach Wertung des Gegners */
export const BOT_FACES = [
  { name: 'Pip', avatar: 'penguin' },
  { name: 'Hazel', avatar: 'hare' },
  { name: 'Rusty', avatar: 'fox' },
  { name: 'Olive', avatar: 'owl' },
  { name: 'Bruno', avatar: 'bear' },
  { name: 'Magnus', avatar: 'moose' },
];

export function botFor(rating: number) {
  const level = rating < 1050 ? 2 : rating < 1250 ? 3 : rating < 1450 ? 4 : 5;
  const face = BOT_FACES[Math.floor(rnd() * BOT_FACES.length)];
  const r = Math.round(rating + (rnd() - 0.5) * 80);
  return { level, name: face.name, avatar: face.avatar, rating: Math.max(800, r) };
}
