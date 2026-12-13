// Spielstand im localStorage (und im CrazyGames-Data-Modul, wenn vorhanden).
import { platform } from './sdk.ts';

export interface SaveData {
  coins: number;
  /** gekaufte Designs: 'board:walnut', 'chk:classic', 'dice:ivory' */
  owned: string[];
  eq: { board: string; chk: string; dice: string };
  /** höchster freigeschalteter Gegner der Leiter */
  ladder: number;
  /** beste Sterne je Gegner (1 Sieg, 2 Gammon, 3 Backgammon) */
  stars: number[];
  games: number;
  wins: number;
  gammons: number;
  onGames: number;
  onWins: number;
  /** gezeigte Tipps (Bits) */
  tips: number;
  /** erstes Spiel beendet */
  tutDone: boolean;
  /** Tutorial durchgespielt oder übersprungen */
  lessonDone: boolean;
  sound: boolean;
  /** Tagesbonus: letzter Tag, Serie */
  day: string;
  streak: number;
  /** Gast-Kennung für Online und Rangliste */
  pid: string;
  rating: number;
  /** zuletzt bekannter Ranglisten-Name */
  name: string;
  /** Spiele heute (für den Tagesziel-Bonus) */
  todayDay: string;
  todayGames: number;
}

export const SAVE_SUFFIX = (import.meta.env.VITE_SAVE_SUFFIX as string | undefined) || '';
const KEY = 'backgammon-lodge-v1' + SAVE_SUFFIX;

function newPid() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return 'g:' + Array.from(a, (b) => (b % 36).toString(36)).join('');
}

function defaults(): SaveData {
  return {
    coins: 0,
    owned: ['board:walnut', 'chk:classic', 'dice:ivory'],
    eq: { board: 'walnut', chk: 'classic', dice: 'ivory' },
    ladder: 0,
    stars: [0, 0, 0, 0, 0, 0, 0, 0],
    games: 0,
    wins: 0,
    gammons: 0,
    onGames: 0,
    onWins: 0,
    tips: 0,
    tutDone: false,
    lessonDone: false,
    sound: true,
    day: '',
    streak: 0,
    pid: newPid(),
    rating: 1200,
    name: '',
    todayDay: '',
    todayGames: 0,
  };
}

function parse(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return null;
    const s = defaults();
    const num = (v: unknown, def: number, max = 1e9) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : def);
    s.coins = num(d.coins, 0);
    if (Array.isArray(d.owned)) s.owned = Array.from(new Set([...s.owned, ...d.owned.filter((x: unknown) => typeof x === 'string')]));
    if (d.eq && typeof d.eq === 'object') {
      for (const k of ['board', 'chk', 'dice'] as const) if (typeof d.eq[k] === 'string' && s.owned.includes(k + ':' + d.eq[k])) s.eq[k] = d.eq[k];
    }
    s.ladder = num(d.ladder, 0, 7);
    if (Array.isArray(d.stars)) s.stars = s.stars.map((_, i) => num(d.stars[i], 0, 3));
    s.games = num(d.games, 0);
    s.wins = num(d.wins, 0);
    s.gammons = num(d.gammons, 0);
    s.onGames = num(d.onGames, 0);
    s.onWins = num(d.onWins, 0);
    s.tips = num(d.tips, 0);
    s.tutDone = !!d.tutDone;
    s.lessonDone = !!d.lessonDone;
    s.sound = d.sound !== false;
    s.day = typeof d.day === 'string' ? d.day : '';
    s.streak = num(d.streak, 0, 9999);
    if (typeof d.pid === 'string' && /^g:[a-z0-9]{12,32}$/.test(d.pid)) s.pid = d.pid;
    s.rating = num(d.rating, 1200, 4000);
    s.name = typeof d.name === 'string' ? d.name.slice(0, 24) : '';
    s.todayDay = typeof d.todayDay === 'string' ? d.todayDay : '';
    s.todayGames = num(d.todayGames, 0, 999);
    return s;
  } catch {
    return null;
  }
}

export function loadSave(): { data: SaveData; fresh: boolean } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* gesperrt */
  }
  const cg = platform.dataGet(KEY);
  const a = parse(raw), b = parse(cg);
  // der Stand mit mehr Spielen gewinnt (anderes Gerät, gelöschter Speicher)
  const best = a && b ? (b.games > a.games ? b : a) : a ?? b;
  return best ? { data: best, fresh: false } : { data: defaults(), fresh: true };
}

export function writeSave(d: SaveData) {
  const s = JSON.stringify(d);
  try {
    localStorage.setItem(KEY, s);
  } catch {
    /* voll oder gesperrt */
  }
  platform.dataSet(KEY, s);
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function yesterday() {
  const d = new Date(Date.now() - 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
