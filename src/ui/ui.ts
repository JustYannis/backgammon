// Kleine DOM-Helfer: Fenster, Hinweise, Sprechblasen, fliegende Münzen.
import { fillIcons, ICONS } from './icons.ts';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let closeCb: (() => void) | null = null;

export function openSheet(html: string, opts: { wide?: boolean; closable?: boolean; onClose?: () => void } = {}): HTMLElement {
  const modal = $('modal');
  const sheet = $('sheet');
  sheet.className = 'sheet' + (opts.wide ? ' wide' : '');
  sheet.innerHTML = (opts.closable !== false ? `<button class="x" data-close aria-label="Close"><span>${ICONS.close}</span></button>` : '') + html;
  fillIcons(sheet);
  modal.classList.remove('hidden');
  closeCb = opts.onClose ?? null;
  sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet(true)));
  modal.onclick = (e) => {
    if (e.target === modal && opts.closable !== false) closeSheet(true);
  };
  sheet.scrollTop = 0;
  return sheet;
}

export function closeSheet(user = false) {
  $('modal').classList.add('hidden');
  const cb = closeCb;
  closeCb = null;
  if (user) cb?.();
}

export function sheetOpen() {
  return !$('modal').classList.contains('hidden');
}

let toastT = 0;
export function toast(text: string, ms = 1600) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = window.setTimeout(() => t.classList.remove('show'), ms);
}

let coachKey = '';
export function coach(text: string | null) {
  const c = $('coach');
  if (!text) {
    c.classList.remove('show');
    coachKey = '';
    return;
  }
  if (coachKey === text) return;
  coachKey = text;
  c.textContent = text;
  c.classList.add('show');
}

const bubbleT: Record<string, number> = {};
export function bubble(id: 'bubbleOpp' | 'bubbleMe', text: string, ms = 2400) {
  const b = $(id);
  b.textContent = text;
  b.classList.add('show');
  clearTimeout(bubbleT[id]);
  bubbleT[id] = window.setTimeout(() => b.classList.remove('show'), ms);
}

/** Münzen fliegen von einer Stelle zur Münzanzeige */
export function flyCoins(fromX: number, fromY: number, n = 8, onEach?: () => void) {
  const fx = $('fx');
  const pill = $('coinPill').getBoundingClientRect();
  const tx = pill.left + 18, ty = pill.top + pill.height / 2;
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'fly';
    c.style.left = fromX + 'px';
    c.style.top = fromY + 'px';
    fx.appendChild(c);
    const dx = (Math.random() - 0.5) * 120, dy = (Math.random() - 0.5) * 80;
    c.animate(
      [
        { transform: 'translate(0,0) scale(.6)', opacity: 0 },
        { transform: `translate(${dx}px,${dy}px) scale(1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${tx - fromX}px,${ty - fromY}px) scale(.7)`, opacity: 1 },
      ],
      { duration: 800 + i * 60, easing: 'cubic-bezier(.5,0,.6,1)' },
    ).onfinish = () => {
      c.remove();
      onEach?.();
    };
  }
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function starsHtml(n: number, max = 3) {
  let h = '';
  for (let i = 0; i < max; i++) h += `<span class="${i < n ? 'on' : ''}">${ICONS.star}</span>`;
  return h;
}
