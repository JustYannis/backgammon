// Fenster: Leiter, Shop, Rangliste, Anleitung, Pause, Ergebnis, Tagesbonus, Online-Suche, Freundesraum.
import type { Game, ResultInfo } from '../game.ts';
import { TODAY_GOAL } from '../game.ts';
import { LADDER } from '../characters.ts';
import { BOARDS, CHECKERS_T, DICE_T, type BoardTheme, type CheckerTheme, type DiceTheme } from '../scene/themes.ts';
import { platform } from '../sdk.ts';
import { audio } from '../audio.ts';
import { fetchTop } from '../net.ts';
import { $, openSheet, closeSheet, esc, starsHtml, toast } from './ui.ts';
import { ICONS } from './icons.ts';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const coinTag = (n: number) => `<span class="coin-ico"></span>${n.toLocaleString('en-US')}`;

// ------------------------------------------------------------------ Leiter
export function ladder(g: Game) {
  const cards = LADDER.map((c, i) => {
    const locked = i > g.save.ladder;
    const stars = g.save.stars[i] ?? 0;
    let diff = '';
    for (let k = 0; k < 8; k++) diff += `<i class="${k <= c.level ? 'on' : ''}"></i>`;
    return `<button class="opp-card ${locked ? 'locked' : ''} ${i === g.save.ladder && !stars ? 'next' : ''}" data-i="${i}" ${locked ? 'aria-disabled="true"' : ''}>
      <img class="face" src="${g.avatars[c.animal]}" alt="" style="background:${c.bg}">
      ${locked ? `<span class="lock">${ICONS.lock}</span>` : ''}
      <b>${c.name}</b><small>${c.title}</small>
      <span class="diff" aria-label="Difficulty ${c.level + 1} of 8">${diff}</span>
      <span class="stars">${starsHtml(stars)}</span>
      <span class="reward">${locked ? 'Beat the one before' : `Win ${c.reward}+ coins`}</span>
    </button>`;
  }).join('');
  const sh = openSheet(`<h2>Lodge ladder</h2><p class="sub">Beat each guest to meet the next. Gammons earn extra stars.</p><div class="ladder">${cards}</div>`, { wide: true });
  sh.querySelectorAll<HTMLButtonElement>('.opp-card').forEach((b) => {
    b.onclick = () => {
      const i = Number(b.dataset.i);
      if (i > g.save.ladder) {
        toast(`Beat ${LADDER[i - 1].name} first`, 1400);
        return;
      }
      audio.click();
      g.startAi(i);
    };
  });
}

// ------------------------------------------------------------------ Shop
type Tab = 'board' | 'chk' | 'dice';
let shopTab: Tab = 'board';

function boardPrev(t: BoardTheme) {
  let tri = '';
  for (let i = 0; i < 6; i++) {
    const c = hex(i % 2 ? t.pointB : t.pointA);
    const left = 8 + i * 22;
    tri += `<i style="left:${left}px;border-bottom-color:${c}"></i><i class="t" style="left:${left}px;border-top-color:${i % 2 ? hex(t.pointA) : hex(t.pointB)}"></i>`;
  }
  return `<div class="prev board" style="border-color:${hex(t.frame)};background:${hex(t.felt)}">${tri}</div>`;
}
function chkPrev(t: CheckerTheme) {
  return `<div class="prev chk"><span style="background:${hex(t.a[0])};border-color:${hex(t.a[1])}"></span><span style="background:${hex(t.b[0])};border-color:${hex(t.b[1])}"></span></div>`;
}
function dicePrev(t: DiceTheme) {
  const pip = (x: number, y: number) => `<i style="left:${x}px;top:${y}px;background:${hex(t.pip)}"></i>`;
  return `<div class="prev dice"><span style="background:${hex(t.body)}">${pip(16, 16)}</span><span style="background:${hex(t.body)}">${pip(6, 6)}${pip(26, 6)}${pip(16, 16)}${pip(6, 26)}${pip(26, 26)}</span></div>`;
}

export function shop(g: Game) {
  const render = () => {
    const list: { id: string; name: string; price: number; prev: string }[] =
      shopTab === 'board' ? BOARDS.map((t) => ({ id: t.id, name: t.name, price: t.price, prev: boardPrev(t) }))
      : shopTab === 'chk' ? CHECKERS_T.map((t) => ({ id: t.id, name: t.name, price: t.price, prev: chkPrev(t) }))
      : DICE_T.map((t) => ({ id: t.id, name: t.name, price: t.price, prev: dicePrev(t) }));
    const items = list.map((it) => {
      const k = shopTab + ':' + it.id;
      const owned = g.save.owned.includes(k);
      const eq = g.save.eq[shopTab] === it.id;
      const poor = !owned && g.save.coins < it.price;
      const btn = eq ? `<span class="buy eq">${ICONS.check.replace('<svg', '<svg width="16" height="16"')} In use</span>`
        : owned ? `<button class="buy owned" data-k="${it.id}">Use</button>`
        : `<button class="buy ${poor ? 'poor' : ''}" data-k="${it.id}">${coinTag(it.price)}</button>`;
      return `<div class="item">${it.prev}<b>${esc(it.name)}</b>${btn}</div>`;
    }).join('');
    const sh = openSheet(`<h2>Lodge shop</h2><p class="sub">You have ${coinTag(g.save.coins)} coins. Win games to earn more.</p>
      <div class="tabs"><button data-t="board" class="${shopTab === 'board' ? 'on' : ''}">Boards</button><button data-t="chk" class="${shopTab === 'chk' ? 'on' : ''}">Checkers</button><button data-t="dice" class="${shopTab === 'dice' ? 'on' : ''}">Dice</button></div>
      <div class="shop">${items}</div>`, { wide: true });
    sh.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => (b.onclick = () => {
      audio.click();
      shopTab = b.dataset.t as Tab;
      render();
    }));
    sh.querySelectorAll<HTMLButtonElement>('button.buy').forEach((b) => (b.onclick = () => {
      const id = b.dataset.k!;
      const k = shopTab + ':' + id;
      const price = list.find((x) => x.id === id)!.price;
      if (!g.save.owned.includes(k)) {
        if (g.save.coins < price) {
          toast('Not enough coins yet', 1400);
          return;
        }
        g.save.coins -= price;
        g.save.owned.push(k);
        g.funnel.hit('shop1');
        audio.coin();
      } else audio.click();
      g.save.eq[shopTab] = id;
      g.persist();
      g.applyThemes();
      g.updateCoins(true);
      render();
    }));
  };
  render();
}

// ------------------------------------------------------------------ Rangliste
let lbTab: 'rating' | 'week' = 'rating';
export function rankings(g: Game) {
  const render = (body: string) => {
    const sh = openSheet(`<h2>Rankings</h2><p class="sub">Online games only. Win to climb.</p>
      <div class="tabs lb-tabs"><button data-t="rating" class="${lbTab === 'rating' ? 'on' : ''}">Top rating</button><button data-t="week" class="${lbTab === 'week' ? 'on' : ''}">Wins this week</button></div>${body}`);
    sh.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => (b.onclick = () => {
      audio.click();
      lbTab = b.dataset.t as 'rating' | 'week';
      load();
    }));
  };
  const load = async () => {
    render('<ol class="lb"><li class="empty">Loading…</li></ol>');
    const tab = lbTab;
    const d = await fetchTop(tab, g.save.pid);
    if (tab !== lbTab || $('modal').classList.contains('hidden')) return;
    if (!d) return render('<ol class="lb"><li class="empty">Rankings are offline right now.</li></ol>');
    const rows = d.top.map((r, i) => `<li class="${d.me && d.me.rank === i + 1 ? 'me' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="sc">${r.score}</span></li>`).join('');
    const mine = d.me ? `<p class="mine">You: #${d.me.rank} · ${d.me.score} ${tab === 'rating' ? 'rating' : 'wins'}</p>` : `<p class="mine">Play an online game to get ranked.</p>`;
    render(`<ol class="lb">${rows || `<li class="empty">${tab === 'week' ? 'No wins yet this week. Be the first!' : 'No ranked games yet. Be the first!'}</li>`}</ol>${mine}`);
  };
  load();
}

// ------------------------------------------------------------------ Anleitung
export function how(g: Game, onDone?: () => void) {
  const steps = [
    ['Goal', 'Move all 15 of your checkers around the board into your home (the last 6 points), then take them off. First one off wins.'],
    ['Moving', 'Roll two dice. Each die moves one checker that many points. Doubles count twice: four moves.'],
    ['Blocked', 'You cannot land where the other player has 2 or more checkers.'],
    ['Hitting', 'Land on a single enemy checker (a blot) to send it to the bar. It must come back in from the start.'],
    ['Bearing off', 'Once all your checkers are home, move them off the board. A gammon (win before they bear off any) counts double.'],
  ];
  const sh = openSheet(`<h2>How to play</h2><p class="sub">Five rules, a lifetime of tactics.</p><ul class="how">${steps.map((s, i) => `<li><span class="n">${i + 1}</span><div><b>${s[0]}</b><p>${s[1]}</p></div></li>`).join('')}</ul>
    <div class="row"><button class="btn primary center small" data-close><b>Got it</b></button>${g.mode === null ? `<button class="btn center small" id="hTut"><b>Play the tutorial</b></button>` : ''}</div>`, { onClose: onDone });
  const t = sh.querySelector<HTMLButtonElement>('#hTut');
  if (t) t.onclick = () => {
    audio.click();
    closeSheet();
    g.startLesson();
  };
}

// ------------------------------------------------------------------ Nach dem Tutorial
/** Wahl nach dem Tutorial (oder nach Skip): online, weiter gegen Pip, Freund einladen, Menü */
export function lessonChoice(g: Game, done: boolean, coins: number) {
  const reward = coins ? `<div class="reward-line" id="lcLine"><span class="coin-ico"></span>+${coins}</div>` : '';
  $('topbar').classList.remove('hidden');
  document.body.classList.add('show-coins');
  const sh = openSheet(`<div class="result lesson-choice"><img class="face" src="${g.avatars.penguin}" alt="" style="background:${LADDER[0].bg}">
    <p class="big win">${done ? "You're ready!" : 'Ready to play?'}</p>
    <p class="sub">${done ? 'You know the basics. Where do you want to play?' : 'Pick a table. The tutorial is under How to play.'}</p>${reward}
    <div class="menu-btns">
      <button class="btn primary big center" id="lcOnline"><b>Play online</b><small>Real players · ranked</small></button>
      <button class="btn center" id="lcAi"><b>${done ? 'Keep playing vs Pip' : 'Play vs Pip'}</b><small>A full game against the computer</small></button>
      <div class="menu-pair">
        <button class="btn center" id="lcFriend"><b>Invite a friend</b></button>
        <button class="btn center" id="lcMenu"><b>Menu</b></button>
      </div>
    </div></div>`, { closable: false });
  if (coins) {
    const rc = sh.querySelector<HTMLElement>('#lcLine')!.getBoundingClientRect();
    setTimeout(() => g.addCoins(coins, { x: rc.left + rc.width / 2, y: rc.top + rc.height / 2 }), 350);
  }
  const go = (id: string, step: string, fn: () => void) => {
    sh.querySelector<HTMLButtonElement>(id)!.onclick = () => {
      audio.click();
      g.funnel.hit(step);
      fn();
    };
  };
  go('#lcOnline', 'c_on', () => {
    g.enterMenu();
    g.playOnline();
  });
  go('#lcAi', 'c_ai', () => g.startAi(0));
  go('#lcFriend', 'c_fr', () => {
    g.enterMenu();
    friend(g);
  });
  go('#lcMenu', 'c_menu', () => g.enterMenu());
}

// ------------------------------------------------------------------ Pause
export function pause(g: Game) {
  const online = g.mode === 'online';
  const sh = openSheet(`<h2>Paused</h2><p class="sub">${online ? 'The clock keeps running in online games.' : 'Take your time.'}</p>
    <div class="menu-btns">
      <button class="btn primary center" data-close><b>Resume</b></button>
      <button class="btn center" id="pSound"><b>Sound: ${g.save.sound ? 'on' : 'off'}</b></button>
      <button class="btn center" id="pHow"><b>How to play</b></button>
      ${g.mode !== 'local' ? `<button class="btn center" id="pResign"><b>Resign</b><small>${online ? 'Counts as a loss' : 'Give up this game'}</small></button>` : ''}
      <button class="btn center" id="pMenu"><b>Leave to menu</b></button>
    </div>`);
  sh.querySelector<HTMLButtonElement>('#pSound')!.onclick = () => {
    g.toggleSound();
    pause(g);
  };
  sh.querySelector<HTMLButtonElement>('#pHow')!.onclick = () => how(g, () => pause(g));
  const rs = sh.querySelector<HTMLButtonElement>('#pResign');
  if (rs) rs.onclick = () => {
    closeSheet();
    g.resign();
  };
  sh.querySelector<HTMLButtonElement>('#pMenu')!.onclick = () => g.enterMenu();
}

// ------------------------------------------------------------------ Ergebnis
export function result(g: Game, r: ResultInfo) {
  const winnerSeat = g.seats[r.winner];
  // immer zuerst klar sagen, wer gewonnen hat; Gammon/Backgammon als Zusatz-Schild
  const kind = r.value === 3 ? 'Backgammon' : r.value === 2 ? 'Gammon' : '';
  const badge = kind ? `<span class="verdict">${kind} · counts ${r.value}×</span>` : '';
  let head = '';
  if (g.mode === 'local') head = `<p class="big win">${esc(winnerSeat.name)} wins!</p>${badge}`;
  else head = `<p class="big ${r.win ? 'win' : 'lose'}">${r.win ? 'You win!' : 'You lose'}</p>${badge}`;
  const face = g.mode === 'ai' && g.char ? `<img class="face" src="${g.avatars[g.char.animal]}" alt="" style="background:${g.char.bg}">` : `<img class="face" src="${g.avatars[winnerSeat.avatar] || g.avatars.guest}" alt="" style="background:${winnerSeat.bg}">`;
  const why = r.reason === 'resign' ? (r.win ? 'Your opponent resigned.' : 'You resigned.') : r.reason === 'timeout' ? (r.win ? 'Your opponent ran out of time.' : 'You ran out of time.') : r.reason === 'left' ? 'Your opponent left the table.' : !r.win && g.mode !== 'local' ? `${esc(winnerSeat.name)} wins this one.` : '';
  const stars = r.stars ? `<div class="stars">${starsHtml(r.stars)}</div>` : '';
  const coins = r.coins ? `<div class="reward-line" id="rwLine"><span class="coin-ico"></span>+<span id="rwNum">${r.coins}</span></div>` : '';
  const friendly = g.mode === 'online' && (g.room || '').startsWith('p-');
  const rating = friendly ? `<p class="rating-line">Friendly table · not rated</p>` : typeof r.rating === 'number' ? `<p class="rating-line">Rating ${r.rating} <span class="${(r.ratingDelta ?? 0) >= 0 ? 'up' : 'down'}">${(r.ratingDelta ?? 0) >= 0 ? '+' : ''}${r.ratingDelta}</span></p>` : '';
  const score = g.mode === 'online' && (g.score[0] + g.score[1] > 1) ? `<p class="goal-line">Table score ${g.score[0]} : ${g.score[1]}</p>` : '';
  const goal = r.goalBonus ? `<p class="goal-line">Daily goal done: ${TODAY_GOAL} games today, +${r.goalBonus} coins!</p>` : g.mode !== 'local' && g.save.todayGames < TODAY_GOAL ? `<p class="goal-line">Today ${g.save.todayGames}/${TODAY_GOAL} games · bonus at ${TODAY_GOAL}</p>` : '';
  const canDouble = r.coins >= 20 && platform.canReward;
  const idx = g.char ? LADDER.indexOf(g.char) : -1;
  const next = g.mode === 'ai' && r.win && idx >= 0 && idx < LADDER.length - 1 ? LADDER[idx + 1] : null;
  let btns = '';
  if (g.mode === 'ai') {
    btns = next ? `<button class="btn primary center" id="rNext"><b>Next: ${next.name}</b><small>${next.title}</small></button><button class="btn center" id="rAgain"><b>Play ${g.char!.name} again</b></button>`
      : `<button class="btn primary center" id="rAgain"><b>${r.win ? 'Play again' : 'Try again'}</b></button>`;
  } else if (g.mode === 'local') btns = `<button class="btn primary center" id="rAgain"><b>Rematch</b></button>`;
  else btns = `<button class="btn primary center" id="rAgain"><b>Rematch</b><small id="rmState">Same opponent</small></button><button class="btn center" id="rNew"><b>New opponent</b></button>`;
  $('topbar').classList.remove('hidden');
  document.body.classList.add('show-coins');
  const sh = openSheet(`<div class="result">${face}${head}${stars}<p class="sub">${why}</p>${coins}${rating}${score}${goal}
    ${canDouble ? `<div class="row"><button class="btn center small" id="rDouble"><b>Watch an ad: double coins</b></button></div>` : ''}
    <div class="row">${btns}<button class="btn center" id="rMenu"><b>Menu</b></button></div></div>`, { closable: false });
  // Münzen gutschreiben
  const total = r.coins + (r.goalBonus || 0);
  if (total > 0) {
    const line = sh.querySelector('#rwLine') ?? sh;
    const rc = (line as HTMLElement).getBoundingClientRect();
    setTimeout(() => g.addCoins(total, { x: rc.left + rc.width / 2, y: rc.top + rc.height / 2 }), 350);
  }
  const dbl = sh.querySelector<HTMLButtonElement>('#rDouble');
  if (dbl) dbl.onclick = async () => {
    dbl.disabled = true;
    audio.setDuck(0);
    const ok = await platform.rewarded();
    audio.setDuck(1);
    if (ok) {
      g.funnel.hit('ad1');
      const n = sh.querySelector('#rwNum');
      if (n) n.textContent = String(r.coins * 2);
      const rc = dbl.getBoundingClientRect();
      g.addCoins(r.coins, { x: rc.left + rc.width / 2, y: rc.top });
      dbl.remove();
    } else {
      dbl.disabled = false;
      toast('No ad available right now', 1500);
    }
  };
  const again = sh.querySelector<HTMLButtonElement>('#rAgain')!;
  again.onclick = async () => {
    audio.click();
    if (g.mode === 'online') {
      again.disabled = true;
      const st = sh.querySelector('#rmState');
      if (st) st.textContent = 'Waiting for opponent…';
      g.rematch();
      return;
    }
    await g.adBreak();
    g.rematch();
  };
  const nx = sh.querySelector<HTMLButtonElement>('#rNext');
  if (nx) nx.onclick = async () => {
    audio.click();
    await g.adBreak();
    g.startAi(idx + 1);
  };
  const nw = sh.querySelector<HTMLButtonElement>('#rNew');
  if (nw) nw.onclick = async () => {
    audio.click();
    g.leaveOnline();
    await g.adBreak();
    g.playOnline();
  };
  sh.querySelector<HTMLButtonElement>('#rMenu')!.onclick = async () => {
    audio.click();
    g.leaveOnline();
    await g.adBreak();
    g.enterMenu();
  };
}

// ------------------------------------------------------------------ Tagesbonus
export function daily(g: Game, streak: number, amount: number, table: number[], claim: () => void) {
  const days = table.map((v, i) => `<span class="${i < streak ? 'on' : ''}">Day ${i + 1}<b>${v}</b></span>`).join('');
  const sh = openSheet(`<div class="daily"><h2>Welcome back!</h2><p class="sub">Daily bonus, day ${streak}. Come back tomorrow for more.</p><div class="days">${days}</div>
    <div class="row"><button class="btn primary center" id="dClaim"><b>Claim ${amount} coins</b></button></div></div>`, { onClose: () => {} , closable: false });
  sh.querySelector<HTMLButtonElement>('#dClaim')!.onclick = () => {
    claim();
    g.persist();
    closeSheet();
  };
}

// ------------------------------------------------------------------ Online
let searchT = 0;
export function searching(g: Game) {
  const start = performance.now();
  const sh = openSheet(`<div class="search"><h2>Finding an opponent</h2><div class="spin"><i></i><i></i></div><span class="time" id="sTime">0:00</span><p class="sub" id="sInfo">Looking for a player near your rating (${g.save.rating}).</p>
    <div class="row"><button class="btn center" id="sCancel"><b>Cancel</b></button></div></div>`, { closable: false });
  clearInterval(searchT);
  searchT = window.setInterval(() => {
    const el = document.getElementById('sTime');
    if (!el) return clearInterval(searchT);
    const s = Math.floor((performance.now() - start) / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
  sh.querySelector<HTMLButtonElement>('#sCancel')!.onclick = () => {
    clearInterval(searchT);
    g.cancelSearch();
  };
}

export function searchInfo(n: number) {
  const el = document.getElementById('sInfo');
  if (el) el.textContent = n > 1 ? `${n} players looking right now.` : 'Few players right now. If nobody shows up soon, a lodge bot will take the seat.';
}

export function connecting(g: Game) {
  const sh = openSheet(`<div class="search"><h2>Joining table</h2><div class="spin"><i></i><i></i></div><div class="row"><button class="btn center" id="cBack"><b>Cancel</b></button></div></div>`, { closable: false });
  sh.querySelector<HTMLButtonElement>('#cBack')!.onclick = () => g.enterMenu();
}

export function netError(g: Game, msg: string) {
  clearInterval(searchT);
  const sh = openSheet(`<h2>Offline</h2><p class="sub">${esc(msg)}</p><div class="row"><button class="btn primary center" id="eAi"><b>Play vs computer</b></button><button class="btn center" id="eMenu"><b>Menu</b></button></div>`, { closable: false });
  sh.querySelector<HTMLButtonElement>('#eAi')!.onclick = () => {
    g.leaveOnline();
    ladder(g);
  };
  sh.querySelector<HTMLButtonElement>('#eMenu')!.onclick = () => g.enterMenu();
}

export function friend(g: Game) {
  const sh = openSheet(`<h2>Play with a friend</h2><p class="sub">Create a private table and send the link, or enter a friend's code.</p>
    <div class="menu-btns"><button class="btn primary center" id="fCreate"><b>Create private table</b></button></div>
    <p class="sub" style="margin-top:18px">Have a code?</p>
    <form class="join" id="fJoin"><input id="fCode" maxlength="6" placeholder="CODE" autocomplete="off" inputmode="text" aria-label="Room code"><button class="btn small center" type="submit"><b>Join</b></button></form>`);
  sh.querySelector<HTMLButtonElement>('#fCreate')!.onclick = () => g.createFriendRoom();
  const inp = sh.querySelector<HTMLInputElement>('#fCode')!;
  inp.addEventListener('pointerdown', (e) => e.stopPropagation());
  sh.querySelector<HTMLFormElement>('#fJoin')!.onsubmit = (e) => {
    e.preventDefault();
    g.joinFriend(inp.value);
  };
}

export function friendWaiting(g: Game, code: string | null) {
  if (!code) {
    openSheet(`<div class="search"><h2>Setting up your table</h2><div class="spin"><i></i><i></i></div></div>`, { closable: false });
    return;
  }
  const url = g.inviteUrl(code);
  const sh = openSheet(`<div class="search"><h2>Your private table</h2><p class="sub">Send this link or code to a friend. The game starts when they sit down.</p>
    <span class="code">${esc(code)}</span>
    <div class="row" style="width:100%"><button class="btn primary center" id="wCopy"><b>Copy invite link</b></button><button class="btn center" id="wBack"><b>Cancel</b></button></div>
    <div class="spin"><i></i><i></i></div><p class="sub">Waiting for your friend…</p></div>`, { closable: false });
  sh.querySelector<HTMLButtonElement>('#wCopy')!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied!', 1300);
    } catch {
      toast(url, 4000);
    }
  };
  sh.querySelector<HTMLButtonElement>('#wBack')!.onclick = () => g.enterMenu();
}

export function rematchOffer(g: Game) {
  const st = document.getElementById('rmState');
  if (st) st.textContent = `${g.seats[1].name} wants a rematch!`;
  else toast(`${g.seats[1].name} wants a rematch`, 2000);
}

export function opponentLeft(g: Game) {
  const st = document.getElementById('rmState');
  const btn = document.getElementById('rAgain') as HTMLButtonElement | null;
  if (st && btn) {
    st.textContent = 'Opponent left';
    btn.disabled = true;
  } else toast(`${g.seats[1].name} left the table`, 2000);
}
