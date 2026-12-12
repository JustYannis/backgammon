// Verbindung zum Online-Server (Cloudflare Worker + Durable Objects): Warteschlange, Räume, Rangliste.
import { platform } from './sdk.ts';

export const SERVER = ((import.meta.env.VITE_LB_URL as string | undefined) || 'https://backgammon-lodge.shredpark.workers.dev').replace(/\/+$/, '');

function wsUrl(path: string, q: Record<string, string>) {
  const u = new URL(SERVER + path);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  for (const [k, v] of Object.entries(q)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Msg = { t: string; [k: string]: any };

export class Socket {
  private ws: WebSocket | null = null;
  onMsg: ((m: Msg) => void) | null = null;
  onClose: ((byUs: boolean) => void) | null = null;
  private byUs = false;
  private pingT = 0;

  open(path: string, q: Record<string, string>, timeout = 9000): Promise<void> {
    this.byUs = false;
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl(path, q));
      } catch (e) {
        reject(e);
        return;
      }
      this.ws = ws;
      const to = setTimeout(() => {
        reject(new Error('timeout'));
        try { ws.close(); } catch { /* egal */ }
      }, timeout);
      ws.onopen = () => {
        clearTimeout(to);
        this.pingT = window.setInterval(() => this.send({ t: 'ping' }), 25_000);
        resolve();
      };
      ws.onerror = () => {
        clearTimeout(to);
        reject(new Error('ws error'));
      };
      ws.onmessage = (e) => {
        let m: Msg;
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.t === 'pong') return;
        this.onMsg?.(m);
      };
      ws.onclose = () => {
        clearTimeout(to);
        clearInterval(this.pingT);
        if (this.ws === ws) this.ws = null;
        this.onClose?.(this.byUs);
      };
    });
  }

  get open_() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  send(o: Msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(o));
  }

  close() {
    this.byUs = true;
    clearInterval(this.pingT);
    try {
      this.ws?.close(1000);
    } catch {
      /* egal */
    }
    this.ws = null;
  }
}

/** Anmelde-Daten für den Server: Gast-Kennung und, falls angemeldet, CrazyGames-Nachweis */
export async function ident(pid: string): Promise<Record<string, string>> {
  const token = (await platform.userToken()) || '';
  return { pid, token };
}

export async function createRoom(): Promise<string | null> {
  try {
    const r = await fetch(SERVER + '/room', { method: 'POST' });
    if (!r.ok) return null;
    const d = await r.json();
    return typeof d.code === 'string' ? d.code : null;
  } catch {
    return null;
  }
}

export interface TopRow {
  name: string;
  score: number;
  pub: string;
  games?: number;
}

export async function fetchTop(board: 'rating' | 'week', pid: string): Promise<{ top: TopRow[]; me: { rank: number; score: number; name: string } | null } | null> {
  try {
    const r = await fetch(`${SERVER}/top?board=${board}&pid=${encodeURIComponent(pid)}`);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** eigene Wertung (für das Menü) */
export async function fetchMe(pid: string, token: string): Promise<{ rating: number; name: string; games: number } | null> {
  try {
    const r = await fetch(`${SERVER}/me`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pid, token }) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
