// ================= TheBet frontend =================
// Говорить з беком через /api/*. Токен у HttpOnly cookie — вручну не чіпаємо.

const state = {
  me: null,
  matches: [],
  sportFilter: 'all',
  sportsFeedFilter: 'all',
  betsFilter: 'all',
  betslip: [],
  bsMode: 'single',
  depOpts: null,
  selDep: null,
  selWd: null,
  currentTicketId: null,
  route: 'home'
};

const BET_STEPS = [50, 100, 500, 1000, 5000, 10000, 50000];

const SPORTS = [
  { id: 'all',        ic: '⭐', name: 'Усі види' },
  { id: 'soccer',     ic: '⚽', name: 'Футбол' },
  { id: 'basketball', ic: '🏀', name: 'Баскетбол' },
  { id: 'hockey',     ic: '🏒', name: 'Хокей' },
  { id: 'football',   ic: '🏈', name: 'Амер. футбол' },
  { id: 'baseball',   ic: '⚾', name: 'Бейсбол' },
  { id: 'mma',        ic: '🥊', name: 'MMA' },
  { id: 'boxing',     ic: '🥊', name: 'Бокс' },
  { id: 'tennis',     ic: '🎾', name: 'Теніс' },
  { id: 'cricket',    ic: '🏏', name: 'Крикет' },
  { id: 'rugby',      ic: '🏉', name: 'Регбі' },
  { id: 'aussie',     ic: '🏉', name: 'AFL' },
  { id: 'handball',   ic: '🤾', name: 'Гандбол' },
  { id: 'ncaaf',      ic: '🏟', name: 'NCAA футбол' },
  { id: 'ncaab',      ic: '🎓', name: 'NCAA баскет' }
];

const CRYPTO_ICONS = {
  usdt_trc20: { sym: '₮', name: 'USDT', net: 'TRC-20' },
  usdt_erc20: { sym: '₮', name: 'USDT', net: 'ERC-20' },
  usdc_erc20: { sym: '$', name: 'USDC', net: 'ERC-20' },
  btc:        { sym: '₿', name: 'BTC',  net: 'Bitcoin' },
  eth:        { sym: 'Ξ', name: 'ETH',  net: 'ERC-20' },
  ltc:        { sym: 'Ł', name: 'LTC',  net: 'Litecoin' },
  bch:        { sym: 'Ƀ', name: 'BCH',  net: 'Bitcoin Cash' }
};

// ================= API wrapper =================
async function api(path, opts = {}) {
  const r = await fetch('/api' + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const txt = await r.text();
  let json; try { json = txt ? JSON.parse(txt) : {}; } catch { json = { raw: txt }; }
  if (!r.ok) {
    const err = new Error(json.error || 'request_failed');
    err.status = r.status;
    err.body = json;
    throw err;
  }
  return json;
}

// ================= UTILS =================
function fmt(cents) { return Math.round((cents || 0) / 100).toLocaleString('uk-UA').replace(/,/g, ' ') + ' ₴'; }
function fmtUah(uah) { return Math.round(uah).toLocaleString('uk-UA').replace(/,/g, ' ') + ' ₴'; }

function toast(kind, ic, txt) {
  const w = document.getElementById('toasts');
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.innerHTML = `<div class="ic">${ic}</div><div>${txt}</div>`;
  w.appendChild(d);
  setTimeout(() => { d.style.opacity = '0'; d.style.transition = '.3s'; setTimeout(() => d.remove(), 300); }, 3500);
}

function openModal(n) {
  document.querySelectorAll('.mb').forEach(m => m.classList.remove('open'));
  document.getElementById('m-' + n).classList.add('open');
}
function closeModal() { document.querySelectorAll('.mb').forEach(m => m.classList.remove('open')); }
document.querySelectorAll('.mb').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModal(); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// ================= AUTH =================
async function refreshMe() {
  try {
    state.me = await api('/auth/me');
  } catch (e) {
    state.me = null;
  }
  renderAuth();
}

function renderAuth() {
  const a = document.getElementById('auth-area');
  if (!state.me) {
    a.innerHTML = `
      <button class="btn btn-ghost" onclick="openModal('login')">Увійти</button>
      <button class="btn btn-primary" onclick="openModal('register')">Реєстрація</button>`;
  } else {
    a.innerHTML = `
      <div class="user-chip">
        <div class="bal"><div class="uah">${fmt(state.me.balance)}</div><div class="lb">баланс</div></div>
        <div class="nm">${state.me.username}</div>
        <div class="avatar">${state.me.username[0].toUpperCase()}</div>
      </div>
      <button class="btn btn-primary" onclick="openDep()">+ Депозит</button>
      <button class="btn btn-ghost" onclick="openWd()">Вивід</button>
      ${state.me.role === 'admin' || state.me.role === 'operator' ? '<a href="/admin.html" class="btn btn-ghost">Admin</a>' : ''}
      <button class="btn btn-ghost" onclick="doLogout()" title="Вийти">↩</button>`;
  }
}

async function doRegister() {
  const email = document.getElementById('reg-email').value.trim();
  const username = document.getElementById('reg-user').value.trim();
  const password = document.getElementById('reg-pwd').value;
  const err = document.getElementById('reg-err'); err.textContent = '';
  try {
    await api('/auth/register', { method: 'POST', body: { email, username, password } });
    await refreshMe();
    closeModal();
    toast('ok', '🎉', 'Акаунт створено. Поповніть рахунок для бонусу +100%.');
  } catch (e) {
    err.textContent = e.body?.error === 'exists' ? 'Логін або email вже зайняті' : (e.body?.error || 'Помилка реєстрації');
  }
}

async function doLogin() {
  const id = document.getElementById('login-user').value.trim();
  const password = document.getElementById('login-pwd').value;
  const err = document.getElementById('login-err'); err.textContent = '';
  try {
    await api('/auth/login', { method: 'POST', body: { id, password } });
    await refreshMe();
    closeModal();
    toast('ok', '👋', 'Вітаємо, ' + state.me.username);
    if (state.route === 'mybets') renderMyBets();
    if (state.route === 'support') renderTickets();
  } catch (e) {
    err.textContent = e.body?.error === 'bad_credentials' ? 'Невірний логін або пароль' : 'Помилка входу';
  }
}

async function doLogout() {
  await api('/auth/logout', { method: 'POST' });
  state.me = null;
  renderAuth();
  if (state.route === 'mybets') renderMyBets();
  if (state.route === 'support') renderTickets();
  toast('ok', '↩', 'Вихід виконано');
}

function requireAuth() {
  if (!state.me) { openModal('register'); return false; }
  return true;
}

// ================= ROUTING =================
function go(r) {
  state.route = r;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('on'));
  document.getElementById('p-' + r).classList.add('on');
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.r === r));
  const l = document.getElementById('layout');
  const sideHide = ['mybets', 'casino', 'bonus', 'support'].includes(r);
  l.classList.toggle('no-side', sideHide);
  if (r === 'home') renderHome();
  if (r === 'sports') renderSports();
  if (r === 'live') renderLive();
  if (r === 'mybets') renderMyBets();
  if (r === 'casino') renderCasinoGrid();
  if (r === 'support') renderTickets();
  location.hash = r;
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => {
  const raw = location.hash.replace('#', '') || 'home';
  const [r, qs] = raw.split('?');
  if (qs) {
    const params = new URLSearchParams(qs);
    if (params.get('sport')) state.sportFilter = params.get('sport');
  }
  if (r !== state.route && document.getElementById('p-' + r)) go(r);
});
function heroCTA() { state.me ? go('sports') : openModal('register'); }

// ================= MATCHES =================
async function loadMatches() {
  try {
    const { matches } = await api('/sports/matches');
    state.matches = matches;
    updateSportsCounts();
    if (state.route === 'home') renderHome();
    if (state.route === 'sports') renderSports();
    if (state.route === 'live') renderLive();
    const now = new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    ['refresh-home', 'refresh-sports', 'refresh-live'].forEach(id => {
      const el = document.getElementById(id); if (el) el.textContent = `оновлено о ${now}`;
    });
  } catch (e) {
    console.warn('loadMatches', e);
  }
}

function updateSportsCounts() {
  const liveTotal = state.matches.filter(m => m.live).length;
  document.getElementById('total-live').textContent = `${liveTotal} в ефірі`;
  renderSportsList();
}
function renderSportsList() {
  const list = document.getElementById('sports-list');
  list.innerHTML = SPORTS.map(s => {
    const matches = s.id === 'all' ? state.matches : state.matches.filter(m => m.sport === s.id);
    const live = matches.filter(m => m.live).length;
    const total = matches.length;
    return `<div class="sport-item ${state.sportFilter === s.id ? 'on' : ''}" onclick="pickSport('${s.id}')">
      <div class="ic">${s.ic}</div><div class="nm">${s.name}</div>
      ${live > 0 ? `<div class="cnt live">${live}</div>` : ''}
      ${total > 0 ? `<div class="cnt">${total}</div>` : ''}
    </div>`;
  }).join('');
}
function pickSport(id) {
  state.sportFilter = id;
  renderSportsList();
  if (state.route !== 'sports' && state.route !== 'live') go('sports');
  else { renderSports(); renderLive(); }
}

function matchLogo(t) {
  if (t.logo) return `<img src="${t.logo}" onerror="this.outerHTML='⚽'">`;
  return '⚽';
}
function pickKey(mid, market, selection, point) { return `${mid}|${market}|${selection}|${point ?? ''}`; }
function isInSlipKey(key) { return state.betslip.some(p => p.key === key); }

function renderMatchCard(m) {
  const odds = m.odds || {};
  const hasDraw = odds.draw !== undefined;
  const totalsCnt = (m.totals || []).length;
  const spreadsCnt = (m.spreads || []).length;
  const extraCnt = totalsCnt + spreadsCnt;
  const k1 = pickKey(m.id, 'h2h', 'home', null);
  const kD = pickKey(m.id, 'h2h', 'draw', null);
  const k2 = pickKey(m.id, 'h2h', 'away', null);
  const coefHTML = `<div class="m-coefs">
    <div class="coef ${isInSlipKey(k1) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"home",${odds.home || 0})'><div class="k">П1</div><div class="v">${(odds.home || 0).toFixed(2)}</div></div>
    ${hasDraw ? `<div class="coef ${isInSlipKey(kD) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"draw",${odds.draw})'><div class="k">Х</div><div class="v">${odds.draw.toFixed(2)}</div></div>`
             : `<div class="coef lock"><div class="k">—</div><div class="v">—</div></div>`}
    <div class="coef ${isInSlipKey(k2) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"away",${odds.away || 0})'><div class="k">П2</div><div class="v">${(odds.away || 0).toFixed(2)}</div></div>
    ${extraCnt > 0
      ? `<div class="coef more" onclick='openMarkets(${JSON.stringify(m.id)})'><div class="cnt">+${extraCnt}</div><div class="lbl">ринків</div></div>`
      : `<div class="coef more" style="opacity:.3;cursor:default"><div class="cnt">—</div><div class="lbl">ринки</div></div>`}
  </div>`;
  let scoreTxt = 'vs';
  if (m.live || m.done) scoreTxt = `${m.home.score ?? 0} : ${m.away.score ?? 0}`;
  else if (m.date) scoreTxt = new Date(m.date).toLocaleString('uk-UA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<div class="m-row">
    <div class="m-info">
      <div class="m-teams"><div class="m-logo">${matchLogo(m.home)}</div><div class="m-team">${m.home.name}</div></div>
      <div class="m-teams"><div class="m-logo">${matchLogo(m.away)}</div><div class="m-team">${m.away.name}</div></div>
    </div>
    <div class="m-time">
      <div class="st ${m.live ? 'live' : ''}">${m.statusText || (m.done ? 'Завершено' : 'Прематч')}</div>
      <div class="sc ${m.live ? '' : 'plain'}">${scoreTxt}</div>
    </div>
    ${coefHTML}
  </div>`;
}
function groupByLeague(matches) {
  const g = {}; matches.forEach(m => { const k = m.league; if (!g[k]) g[k] = []; g[k].push(m); }); return g;
}
function renderMatchFeed(containerId, matches) {
  const c = document.getElementById(containerId);
  if (!matches.length) {
    c.innerHTML = `<div class="feed-empty"><div class="ic">📺</div><h3>Матчів зараз немає</h3><p>Спробуйте інший спорт або оновіть сторінку за кілька хвилин.</p></div>`;
    return;
  }
  const groups = groupByLeague(matches);
  c.innerHTML = Object.entries(groups).map(([lg, arr]) => `
    <div class="match-g">
      <div class="lg"><span>${arr[0].live ? '● ' : ''}${lg}</span><span>${arr.length} ${arr.length === 1 ? 'подія' : 'подій'}</span></div>
      ${arr.map(renderMatchCard).join('')}
    </div>`).join('');
}
function filterBySport(ms) { return state.sportFilter === 'all' ? ms : ms.filter(m => m.sport === state.sportFilter); }
function renderHome() {
  const ms = state.matches.filter(m => m.live).slice(0, 12);
  renderMatchFeed('home-matches', ms.length ? ms : state.matches.slice(0, 10));
  renderHomeGames();
}
function renderHomeGames() {
  const games = [
    { id: 'slot',  n: 'Neon Reels',   p: 'TheBet', cls: 'g-slot',  ic: '🎰', tag: 'Грати' },
    { id: 'crash', n: 'Rocket Crash', p: 'TheBet', cls: 'g-crash', ic: '🚀', tag: 'Грати' },
    { id: 'mines', n: 'Mines',        p: 'TheBet', cls: 'g-mines', ic: '💣', tag: 'Грати' },
    { id: null,    n: 'Cyber Roulette', p: 'Evolution', cls: 'g-rl', ic: '🎡', tag: 'Скоро' }
  ];
  document.getElementById('home-games').innerHTML = games.map(g => `
    <div class="game" onclick="${g.id ? `openGame('${g.id}')` : 'comingSoon()'}">
      <div class="tag ${g.tag === 'Скоро' ? 'soon' : ''}">${g.tag}</div>
      <div class="thumb ${g.cls}">${g.ic}</div>
      <div class="meta"><div class="n">${g.n}</div><div class="p">${g.p}</div></div>
    </div>`).join('');
}
function setSportsFilter(f) {
  state.sportsFeedFilter = f;
  document.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x.dataset.f === f));
  renderSports();
}
function renderSports() {
  const sp = SPORTS.find(s => s.id === state.sportFilter);
  document.getElementById('sports-title').textContent = sp && sp.id !== 'all' ? sp.name : 'Усі види спорту';
  let ms = filterBySport(state.matches);
  if (state.sportsFeedFilter === 'live') ms = ms.filter(m => m.live);
  else if (state.sportsFeedFilter === 'pre') ms = ms.filter(m => !m.live && !m.done);
  renderMatchFeed('sports-matches', ms);
}
function renderLive() {
  renderMatchFeed('live-matches', filterBySport(state.matches).filter(m => m.live));
}

// ================= BETSLIP =================
function pickH2H(mid, sel, coef) {
  if (!coef) return;
  const m = state.matches.find(x => x.id === mid); if (!m) return;
  const label = { home: m.home.name, draw: 'Нічия', away: m.away.name }[sel];
  togglePick({ mid, market: 'h2h', selection: sel, point: null, coef, label, home: m.home.name, away: m.away.name, league: m.league });
}
function pickTotal(mid, point, side, coef) {
  if (!coef) return;
  const m = state.matches.find(x => x.id === mid); if (!m) return;
  const label = `${side === 'over' ? 'Тотал Б' : 'Тотал М'} ${point}`;
  togglePick({ mid, market: 'totals', selection: side, point, coef, label, home: m.home.name, away: m.away.name, league: m.league });
}
function pickSpread(mid, point, side, coef, signedPoint) {
  if (!coef) return;
  const m = state.matches.find(x => x.id === mid); if (!m) return;
  const label = `${side === 'home' ? m.home.name : m.away.name} (${signedPoint > 0 ? '+' : ''}${signedPoint})`;
  togglePick({ mid, market: 'spreads', selection: side, point, coef, label, home: m.home.name, away: m.away.name, league: m.league, signedPoint });
}
function togglePick(p) {
  if (!requireAuth()) return;
  const key = pickKey(p.mid, p.market, p.selection, p.point);
  p.key = key;
  const i = state.betslip.findIndex(x => x.key === key);
  if (i >= 0) state.betslip.splice(i, 1);
  else {
    // одна подія в купоні — тільки одне плече одного ринку
    const same = state.betslip.findIndex(x => x.mid === p.mid && x.market === p.market && (p.market !== 'h2h' ? x.point === p.point : true));
    if (same >= 0) state.betslip.splice(same, 1);
    state.betslip.push(p);
  }
  renderBetslip();
  if (document.getElementById('m-markets').classList.contains('open')) renderMarketsBody();
  if (state.route === 'sports') renderSports();
  if (state.route === 'live') renderLive();
  if (state.route === 'home') renderHome();
}

let currentMarketsMid = null;
function openMarkets(mid) {
  currentMarketsMid = mid;
  const m = state.matches.find(x => x.id === mid); if (!m) return;
  document.getElementById('mk-title').textContent = `${m.home.name} — ${m.away.name}`;
  renderMarketsBody();
  openModal('markets');
}
function renderMarketsBody() {
  const m = state.matches.find(x => x.id === currentMarketsMid); if (!m) return;
  const odds = m.odds || {};
  const hasDraw = odds.draw !== undefined;
  const parts = [];

  parts.push(`<div class="mk-section"><h4>Результат матчу (1X2)</h4>
    <div class="m-coefs" style="grid-template-columns:repeat(${hasDraw ? 3 : 2},1fr)">
      <div class="coef ${isInSlipKey(pickKey(m.id,'h2h','home',null)) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"home",${odds.home || 0})'><div class="k">П1 · ${m.home.name}</div><div class="v">${(odds.home || 0).toFixed(2)}</div></div>
      ${hasDraw ? `<div class="coef ${isInSlipKey(pickKey(m.id,'h2h','draw',null)) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"draw",${odds.draw})'><div class="k">Нічия</div><div class="v">${odds.draw.toFixed(2)}</div></div>` : ''}
      <div class="coef ${isInSlipKey(pickKey(m.id,'h2h','away',null)) ? 'on' : ''}" onclick='pickH2H(${JSON.stringify(m.id)},"away",${odds.away || 0})'><div class="k">П2 · ${m.away.name}</div><div class="v">${(odds.away || 0).toFixed(2)}</div></div>
    </div></div>`);

  if (m.totals?.length) {
    parts.push(`<div class="mk-section"><h4>Тотал (over/under) <span style="color:var(--muted)">${m.totals.length} ліній</span></h4>
      <div class="mk-head-row"><div>Лінія</div><div>Більше</div><div>Менше</div></div>
      ${m.totals.map(t => `<div class="mk-row">
        <div class="pt">${t.point}</div>
        <div class="mk-oc ${isInSlipKey(pickKey(m.id,'totals','over',t.point)) ? 'on' : ''}" onclick='pickTotal(${JSON.stringify(m.id)},${t.point},"over",${t.over || 0})'><span class="lbl">Б ${t.point}</span><span class="v">${(t.over || 0).toFixed(2)}</span></div>
        <div class="mk-oc ${isInSlipKey(pickKey(m.id,'totals','under',t.point)) ? 'on' : ''}" onclick='pickTotal(${JSON.stringify(m.id)},${t.point},"under",${t.under || 0})'><span class="lbl">М ${t.point}</span><span class="v">${(t.under || 0).toFixed(2)}</span></div>
      </div>`).join('')}
    </div>`);
  }

  if (m.spreads?.length) {
    parts.push(`<div class="mk-section"><h4>Фора (handicap) <span style="color:var(--muted)">${m.spreads.length} ліній</span></h4>
      <div class="mk-head-row"><div>Лінія</div><div>${m.home.name}</div><div>${m.away.name}</div></div>
      ${m.spreads.map(s => {
        const hp = s.homePoint, ap = s.awayPoint;
        return `<div class="mk-row">
          <div class="pt">${s.point}</div>
          <div class="mk-oc ${isInSlipKey(pickKey(m.id,'spreads','home',s.point)) ? 'on' : ''}" onclick='pickSpread(${JSON.stringify(m.id)},${s.point},"home",${s.home || 0},${hp})'><span class="lbl">Ф1 ${hp > 0 ? '+' : ''}${hp}</span><span class="v">${(s.home || 0).toFixed(2)}</span></div>
          <div class="mk-oc ${isInSlipKey(pickKey(m.id,'spreads','away',s.point)) ? 'on' : ''}" onclick='pickSpread(${JSON.stringify(m.id)},${s.point},"away",${s.away || 0},${ap})'><span class="lbl">Ф2 ${ap > 0 ? '+' : ''}${ap}</span><span class="v">${(s.away || 0).toFixed(2)}</span></div>
        </div>`;
      }).join('')}
    </div>`);
  }

  document.getElementById('mk-body').innerHTML = parts.join('');
}
function removePick(i) {
  state.betslip.splice(i, 1); renderBetslip();
  if (state.route === 'sports') renderSports();
  if (state.route === 'live') renderLive();
  if (state.route === 'home') renderHome();
}
function setBsMode(m) {
  state.bsMode = m;
  document.querySelectorAll('[data-bs]').forEach(x => x.classList.toggle('on', x.dataset.bs === m));
  updateBsCalc();
}
function renderBetslip() {
  const body = document.getElementById('bs-body');
  const foot = document.getElementById('bs-foot');
  document.getElementById('bs-count').textContent = state.betslip.length
    ? `${state.betslip.length} ${state.betslip.length === 1 ? 'подія' : 'подій'}` : '0 подій';
  if (!state.betslip.length) {
    body.innerHTML = `<div class="bs-empty"><div class="ic">🎟</div>Купон пустий.<br>Натисніть коефіцієнт матчу, щоб додати.</div>`;
    foot.style.display = 'none'; return;
  }
  body.innerHTML = state.betslip.map((p, i) => `
    <div class="bs-pick">
      <button class="rm" onclick="removePick(${i})">×</button>
      <div class="lg">${p.league} · ${p.market === 'h2h' ? '1X2' : p.market === 'totals' ? 'Тотал' : 'Фора'}</div>
      <div class="mtch">${p.home} — ${p.away}</div>
      <div class="mkt"><span class="sel">${p.label}</span><span class="k">${p.coef.toFixed(2)}</span></div>
    </div>`).join('');
  foot.style.display = 'block';
  updateBsCalc();
}
function bsMax() { if (!state.me) return; document.getElementById('bs-stake').value = Math.floor(state.me.balance / 100); updateBsCalc(); }
function updateBsCalc() {
  const stake = parseFloat(document.getElementById('bs-stake').value) || 0;
  let coef = 0, payout = 0;
  if (state.bsMode === 'express' || state.betslip.length === 1) {
    coef = state.betslip.reduce((a, p) => a * p.coef, 1);
    payout = stake * coef;
  } else {
    const per = stake / state.betslip.length;
    coef = state.betslip.length ? state.betslip.reduce((a, p) => a + p.coef, 0) / state.betslip.length : 0;
    payout = state.betslip.reduce((a, p) => a + per * p.coef, 0);
  }
  document.getElementById('bs-coef').textContent = coef ? coef.toFixed(2) : '—';
  document.getElementById('bs-payout').textContent = fmtUah(payout);
  document.getElementById('bs-btn').disabled = !(stake >= 10 && state.me && stake * 100 <= state.me.balance);
}
async function placeBets() {
  if (!requireAuth()) return;
  const stake = parseFloat(document.getElementById('bs-stake').value) || 0;
  if (stake < 10) { toast('err', '⚠', 'Мінімальна ставка 10 ₴'); return; }
  const type = state.bsMode === 'express' && state.betslip.length > 1 ? 'express' : 'single';
  try {
    await api('/bets', { method: 'POST', body: {
      type, stake,
      picks: state.betslip.map(p => ({
        matchId: p.mid, league: p.league, home: p.home, away: p.away,
        market: p.market, selection: p.selection, point: p.point,
        label: p.label, coef: p.coef
      }))
    } });
    state.betslip = [];
    document.getElementById('bs-stake').value = '';
    renderBetslip();
    await refreshMe();
    toast('ok', '🎟', 'Ставка прийнята на ' + fmtUah(stake));
    if (state.route === 'sports') renderSports();
    if (state.route === 'live') renderLive();
    if (state.route === 'home') renderHome();
  } catch (e) {
    toast('err', '⚠', e.body?.error === 'insufficient_balance' ? 'Недостатньо коштів' : 'Помилка: ' + e.message);
  }
}

// ================= MY BETS =================
function setBetsFilter(f) {
  state.betsFilter = f;
  document.querySelectorAll('[data-mbf]').forEach(x => x.classList.toggle('on', x.dataset.mbf === f));
  renderMyBets();
}
async function renderMyBets() {
  if (!state.me) {
    ['st-inplay'].forEach(id => document.getElementById(id).textContent = '0 ₴');
    ['st-total', 'st-won', 'st-profit'].forEach(id => document.getElementById(id).textContent = '0');
    document.getElementById('bet-hist').innerHTML = `<div class="feed-empty"><div class="ic">👤</div><h3>Увійдіть в акаунт</h3><p>Щоб переглянути ставки — зареєструйтесь або увійдіть.</p><button class="btn btn-primary" onclick="openModal('register')">Створити акаунт</button></div>`;
    return;
  }
  try {
    const [stats, bets] = await Promise.all([
      api('/user/stats'),
      api(`/bets?status=${state.betsFilter}&limit=50`)
    ]);
    document.getElementById('st-inplay').textContent = fmt(stats.inplayStake);
    document.getElementById('st-total').textContent = stats.totalBets;
    document.getElementById('st-won').textContent = stats.wonBets;
    document.getElementById('st-profit').textContent = fmt(stats.profit);
    const h = document.getElementById('bet-hist');
    if (!bets.bets.length) {
      h.innerHTML = `<div class="feed-empty"><div class="ic">🎟</div><h3>Поки нічого</h3><p>Зробіть першу ставку в розділі Спорт.</p><button class="btn btn-primary" onclick="go('sports')">До матчів</button></div>`;
      return;
    }
    h.innerHTML = bets.bets.map(b => {
      const st = { wait: ['wait', 'В ГРІ'], win: ['win', 'ВИГРАШ'], lose: ['lose', 'ПРОГРАШ'] }[b.status] || ['wait', b.status.toUpperCase()];
      return `<div class="bet-item">
        <div class="bi-head">
          <div class="l"><span class="t">${b.type === 'express' ? 'Експрес' : 'Ординар'}</span><span class="id">#${1000 + b.id}</span><span>${new Date(b.createdAt).toLocaleString('uk-UA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>
          <div class="st ${st[0]}">${st[1]}</div>
        </div>
        <div class="bi-body">${b.picks.map(p => `
          <div class="bi-pick">
            <div>
              <div class="mt">${p.league}</div>
              <div>${p.homeTeam} — ${p.awayTeam}</div>
              <div style="color:var(--accent);font-weight:700;font-size:12px;margin-top:3px">${p.label}</div>
            </div>
            <div style="font-weight:900;color:var(--accent)">${p.coef.toFixed(2)}</div>
          </div>`).join('')}</div>
        <div class="bi-foot">
          <div><div class="l">Ставка</div><div class="v">${fmt(b.stake)}</div></div>
          <div><div class="l">Коеф.</div><div class="v">${b.totalCoef.toFixed(2)}</div></div>
          <div><div class="l">${b.status === 'win' ? 'Виплата' : 'Потенційна виплата'}</div><div class="v" style="color:var(--gold)">${fmt(b.potentialPayout)}</div></div>
        </div>
      </div>`;
    }).join('');
  } catch (e) {
    console.warn('renderMyBets', e);
  }
}

// ================= CASINO =================
function renderCasinoGrid() {
  const games = [
    { id: 'slot',  n: 'Neon Reels',   p: 'TheBet Originals', cls: 'g-slot',  ic: '🎰', tag: 'Грати', hot: 1 },
    { id: 'crash', n: 'Rocket Crash', p: 'TheBet Originals', cls: 'g-crash', ic: '🚀', tag: 'Грати' },
    { id: 'mines', n: 'Mines',        p: 'TheBet Originals', cls: 'g-mines', ic: '💣', tag: 'Грати', hot: 1 },
    { id: null, n: 'Cyber Roulette', p: 'Evolution',  cls: 'g-rl', ic: '🎡', tag: 'Скоро' },
    { id: null, n: 'Blackjack Pro',  p: 'Pragmatic',  cls: 'g-bj', ic: '♠', tag: 'Скоро' },
    { id: null, n: 'Baccarat',       p: 'Evolution',  cls: 'g-bc', ic: '🂠', tag: 'Скоро' },
    { id: null, n: 'Dragon Spin',    p: 'Bally',      cls: 'g-dr', ic: '🐉', tag: 'Скоро' },
    { id: null, n: 'Plinko Pro',     p: 'Stake',      cls: 'g-pl', ic: '⚫', tag: 'Скоро' },
    { id: null, n: 'Golden Dice',    p: 'BGaming',    cls: 'g-dc', ic: '🎲', tag: 'Скоро' },
    { id: null, n: 'Hi-Lo',          p: 'TheBet',     cls: 'g-hl', ic: '🎴', tag: 'Скоро' },
    { id: null, n: 'Keno Rush',      p: 'BGaming',    cls: 'g-kn', ic: '🔢', tag: 'Скоро' },
    { id: null, n: 'Tower',          p: 'Spribe',     cls: 'g-tw', ic: '🗼', tag: 'Скоро' }
  ];
  document.getElementById('casino-games').innerHTML = games.map(g => `
    <div class="game" onclick="${g.id ? `openGame('${g.id}')` : 'comingSoon()'}">
      <div class="tag ${g.tag === 'Скоро' ? 'soon' : g.hot ? 'hot' : ''}">${g.tag}</div>
      <div class="thumb ${g.cls}">${g.ic}</div>
      <div class="meta"><div class="n">${g.n}</div><div class="p">${g.p}</div></div>
    </div>`).join('');
}
function openGame(g) {
  if (!requireAuth()) return;
  if (g === 'slot') { openModal('slot'); slotInit(); }
  else if (g === 'crash') { openModal('crash'); crashInit(); }
  else if (g === 'mines') { openModal('mines'); minesInit(); }
}
function comingSoon() { toast('ok', '⏳', 'Гра буде доступна незабаром.'); }
function refreshGameBalances() {
  if (!state.me) return;
  ['slot-bal', 'crash-bal', 'mines-bal'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = fmt(state.me.balance); });
}

// ---------- SLOT ----------
const SYMS = ['🍒', '🍋', '🍊', '🍇', '🔔', '⭐', '💎', '7️⃣'];
let slotBetAmt = 100, slotSpinning = false;
function slotInit() {
  slotBetAmt = 100; document.getElementById('slot-bet').textContent = fmtUah(slotBetAmt);
  refreshGameBalances();
  document.getElementById('slot-last').textContent = '0 ₴';
  document.getElementById('win-flash').classList.remove('show');
  for (let i = 0; i < 3; i++) {
    const t = document.getElementById('reel-' + i);
    t.style.transition = 'none'; t.style.transform = 'translateY(0)';
    t.innerHTML = Array.from({ length: 3 }, () => `<div class="reel-sym">${SYMS[Math.floor(Math.random() * SYMS.length)]}</div>`).join('');
  }
}
function slotBet(d) {
  const i = BET_STEPS.indexOf(slotBetAmt); const ni = Math.max(0, Math.min(BET_STEPS.length - 1, i + d));
  slotBetAmt = BET_STEPS[ni]; document.getElementById('slot-bet').textContent = fmtUah(slotBetAmt);
}
async function slotSpin() {
  if (slotSpinning) return;
  slotSpinning = true;
  document.getElementById('slot-spin-btn').disabled = true;
  document.getElementById('win-flash').classList.remove('show');
  try {
    const res = await api('/casino/slot/spin', { method: 'POST', body: { bet: slotBetAmt } });
    const finals = res.grid;
    for (let i = 0; i < 3; i++) {
      const track = document.getElementById('reel-' + i);
      const extra = 20 + i * 8;
      const syms = Array.from({ length: extra }, () => SYMS[Math.floor(Math.random() * SYMS.length)]).concat(finals[i]);
      track.innerHTML = syms.map(s => `<div class="reel-sym">${s}</div>`).join('');
      const stopAt = (syms.length - 3) * 80;
      track.style.transition = 'none'; track.style.transform = 'translateY(0)'; void track.offsetHeight;
      track.style.transition = `transform ${2 + i * 0.4}s cubic-bezier(.17,.67,.3,1)`;
      track.style.transform = `translateY(-${stopAt}px)`;
    }
    setTimeout(() => {
      if (res.payout > 0) {
        document.getElementById('slot-last').textContent = fmt(res.payout);
        const f = document.getElementById('win-flash'); f.textContent = `🎉 Виграш ${fmt(res.payout)}`; f.classList.add('show');
      }
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      slotSpinning = false; document.getElementById('slot-spin-btn').disabled = false;
    }, 2800);
  } catch (e) {
    slotSpinning = false; document.getElementById('slot-spin-btn').disabled = false;
    toast('err', '⚠', e.body?.error === 'insufficient_balance' ? 'Недостатньо коштів' : 'Помилка');
  }
}

// ---------- CRASH ----------
let crashBetAmt = 100, crashActive = false, crashBetted = false, crashMult = 1, crashStart = 0, crashRAF = 0, crashCanvas, crashCtx, crashHist = [], crashBust = null;
function crashInit() {
  crashBetAmt = 100; document.getElementById('crash-bet').textContent = fmtUah(crashBetAmt);
  refreshGameBalances();
  document.getElementById('crash-mult').textContent = '1.00×';
  document.getElementById('crash-mult').classList.remove('bust');
  document.getElementById('crash-btn').textContent = 'Поставити';
  document.getElementById('crash-btn').className = 'crash-btn bet';
  document.getElementById('crash-btn').disabled = false;
  document.getElementById('crash-last').textContent = '0 ₴';
  crashActive = false; crashBetted = false; renderCrashHist();
  crashCanvas = document.getElementById('crash-canvas'); crashCtx = crashCanvas.getContext('2d');
  resizeCrashCanvas(); drawCrashIdle();
}
function resizeCrashCanvas() {
  const r = crashCanvas.getBoundingClientRect();
  crashCanvas.width = r.width * devicePixelRatio; crashCanvas.height = r.height * devicePixelRatio;
  crashCtx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
function drawCrashIdle() {
  const w = crashCanvas.width / devicePixelRatio, h = crashCanvas.height / devicePixelRatio;
  crashCtx.clearRect(0, 0, w, h); crashCtx.strokeStyle = 'rgba(255,255,255,.05)';
  for (let i = 0; i < 5; i++) { crashCtx.beginPath(); crashCtx.moveTo(0, h * i / 5); crashCtx.lineTo(w, h * i / 5); crashCtx.stroke(); }
}
function crashBet(d) {
  if (crashActive) return;
  const i = BET_STEPS.indexOf(crashBetAmt); const ni = Math.max(0, Math.min(BET_STEPS.length - 1, i + d));
  crashBetAmt = BET_STEPS[ni]; document.getElementById('crash-bet').textContent = fmtUah(crashBetAmt);
}
async function crashAction() {
  const btn = document.getElementById('crash-btn');
  if (!crashActive) {
    try {
      const res = await api('/casino/crash/bet', { method: 'POST', body: { bet: crashBetAmt } });
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      crashBetted = true; crashActive = true; crashMult = 1; crashStart = performance.now();
      btn.textContent = 'Забрати · 1.00×'; btn.className = 'crash-btn cash';
      crashLoop();
    } catch (e) {
      toast('err', '⚠', e.body?.error === 'insufficient_balance' ? 'Недостатньо коштів' : 'Помилка');
    }
  } else if (crashBetted) {
    crashBetted = false;
    btn.disabled = true;
    try {
      const res = await api('/casino/crash/cashout', { method: 'POST', body: { multiplier: crashMult } });
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      if (res.won) {
        document.getElementById('crash-last').textContent = fmt(res.payout);
        btn.textContent = 'Виграш ' + fmt(res.payout);
      } else {
        crashBust = res.bust; onCrashBust();
      }
    } catch (e) { toast('err', '⚠', 'Помилка кешаута'); }
  }
}
function crashLoop() {
  const t = (performance.now() - crashStart) / 1000;
  crashMult = Math.pow(Math.E, 0.08 * t);
  drawCrashCurve(false);
  document.getElementById('crash-mult').textContent = crashMult.toFixed(2) + '×';
  if (crashBetted) document.getElementById('crash-btn').textContent = 'Забрати · ' + crashMult.toFixed(2) + '×';
  // автоперевірка bust — якщо сервер видасть bust при cashout, ми його покажемо
  if (crashMult > 1000) { onCrashBust(); return; }
  crashRAF = requestAnimationFrame(crashLoop);
}
function drawCrashCurve(bust) {
  const w = crashCanvas.width / devicePixelRatio, h = crashCanvas.height / devicePixelRatio;
  crashCtx.clearRect(0, 0, w, h); crashCtx.strokeStyle = 'rgba(255,255,255,.05)';
  for (let i = 0; i < 5; i++) { crashCtx.beginPath(); crashCtx.moveTo(0, h * i / 5); crashCtx.lineTo(w, h * i / 5); crashCtx.stroke(); }
  const maxT = 5, maxM = Math.max(2, crashMult * 1.1);
  const t = (performance.now() - crashStart) / 1000;
  crashCtx.strokeStyle = bust ? '#ff3d5c' : '#00e5ff'; crashCtx.lineWidth = 3;
  crashCtx.beginPath();
  for (let i = 0; i <= 100; i++) {
    const tt = i / 100 * Math.min(t, maxT); const mm = Math.pow(Math.E, 0.08 * tt);
    const x = (tt / maxT) * w; const y = h - (Math.min(mm, maxM) / maxM) * h;
    i === 0 ? crashCtx.moveTo(x, y) : crashCtx.lineTo(x, y);
  }
  crashCtx.stroke();
  crashCtx.lineTo((Math.min(t, maxT) / maxT) * w, h); crashCtx.lineTo(0, h); crashCtx.closePath();
  crashCtx.fillStyle = bust ? 'rgba(255,61,92,.15)' : 'rgba(0,229,255,.1)'; crashCtx.fill();
}
function onCrashBust() {
  cancelAnimationFrame(crashRAF);
  drawCrashCurve(true);
  const f = document.getElementById('crash-mult');
  f.textContent = (crashBust || crashMult).toFixed(2) + '× BUST'; f.classList.add('bust');
  const btn = document.getElementById('crash-btn');
  if (crashBetted) { btn.textContent = 'BUST'; btn.className = 'crash-btn bust'; crashBetted = false; }
  btn.disabled = true;
  crashHist.unshift(crashBust || crashMult); if (crashHist.length > 10) crashHist.pop(); renderCrashHist();
  setTimeout(() => {
    f.classList.remove('bust'); f.textContent = '1.00×';
    btn.disabled = false; btn.textContent = 'Поставити'; btn.className = 'crash-btn bet';
    crashActive = false; crashBust = null; drawCrashIdle();
  }, 2600);
}
function renderCrashHist() {
  document.getElementById('crash-hist').innerHTML = crashHist.map(v => {
    const c = v < 1.5 ? 'low' : v < 3 ? 'mid' : 'hi';
    return `<div class="chp ${c}">${v.toFixed(2)}×</div>`;
  }).join('');
}

// ---------- MINES ----------
let minesBetAmt = 100, minesActive = false, minesRevealed = [];
function minesInit() {
  minesBetAmt = 100; document.getElementById('mines-bet').textContent = fmtUah(minesBetAmt);
  refreshGameBalances(); minesReset();
}
function minesBet(d) {
  if (minesActive) return;
  const i = BET_STEPS.indexOf(minesBetAmt); const ni = Math.max(0, Math.min(BET_STEPS.length - 1, i + d));
  minesBetAmt = BET_STEPS[ni]; document.getElementById('mines-bet').textContent = fmtUah(minesBetAmt);
}
function minesReset() {
  minesActive = false;
  document.getElementById('mines-mult').textContent = '1.00×';
  document.getElementById('mines-win').textContent = '0 ₴';
  document.getElementById('mines-btn').textContent = 'Старт';
  document.getElementById('mines-btn').className = 'crash-btn bet';
  document.getElementById('mines-btn').disabled = false;
  const g = document.getElementById('mines-grid'); g.innerHTML = '';
  for (let i = 0; i < 25; i++) {
    const c = document.createElement('div'); c.className = 'cell'; c.dataset.i = i;
    c.onclick = () => minesPick(i); g.appendChild(c);
  }
  minesRevealed = Array(25).fill(false);
}
async function minesAction() {
  if (!minesActive) {
    try {
      const mines = parseInt(document.getElementById('mines-count').value, 10);
      const res = await api('/casino/mines/start', { method: 'POST', body: { bet: minesBetAmt, mines } });
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      minesActive = true; minesRevealed = Array(25).fill(false);
      document.querySelectorAll('.cell').forEach(c => { c.className = 'cell'; c.textContent = ''; c.style.opacity = ''; });
      document.getElementById('mines-mult').textContent = '1.00×';
      document.getElementById('mines-win').textContent = '0 ₴';
      document.getElementById('mines-btn').textContent = 'Забрати';
      document.getElementById('mines-btn').className = 'crash-btn cash';
    } catch (e) {
      toast('err', '⚠', e.body?.error === 'insufficient_balance' ? 'Недостатньо коштів' : 'Помилка');
    }
  } else {
    try {
      const res = await api('/casino/mines/cashout', { method: 'POST' });
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      revealLayout(res.layout);
      toast('gold', '💰', 'Забрано ' + fmt(res.payout));
      minesActive = false;
      document.getElementById('mines-btn').textContent = 'Старт';
      document.getElementById('mines-btn').className = 'crash-btn bet';
    } catch (e) { toast('err', '⚠', 'Помилка кешаута'); }
  }
}
async function minesPick(i) {
  if (!minesActive || minesRevealed[i]) return;
  minesRevealed[i] = true;
  const cell = document.querySelector(`.cell[data-i="${i}"]`);
  try {
    const res = await api('/casino/mines/pick', { method: 'POST', body: { index: i } });
    if (res.hit === 'mine') {
      cell.classList.add('rev', 'mine'); cell.textContent = '💣';
      state.me.balance = res.balance; renderAuth(); refreshGameBalances();
      revealLayout(res.layout);
      minesActive = false;
      document.getElementById('mines-win').textContent = '0 ₴ · BUST';
      document.getElementById('mines-btn').textContent = 'Старт';
      document.getElementById('mines-btn').className = 'crash-btn bet';
      return;
    }
    cell.classList.add('rev', 'gem'); cell.textContent = '💎';
    document.getElementById('mines-mult').textContent = res.multiplier.toFixed(2) + '×';
    document.getElementById('mines-win').textContent = fmt(res.payout);
  } catch (e) { toast('err', '⚠', 'Помилка'); }
}
function revealLayout(layout) {
  for (let i = 0; i < 25; i++) {
    const cell = document.querySelector(`.cell[data-i="${i}"]`);
    if (!minesRevealed[i]) {
      if (layout[i] === 'm') { cell.classList.add('rev', 'mine'); cell.textContent = '💣'; }
      else { cell.classList.add('rev'); cell.style.opacity = '.4'; cell.textContent = '💎'; }
    }
  }
}

// ================= DEPOSIT =================
async function openDep() {
  if (!requireAuth()) return;
  openModal('deposit');
  if (!state.depOpts) state.depOpts = await api('/deposit/options');
  renderCryptoGrid();
  selectCrypto(state.depOpts.cryptos[0].id);
  document.getElementById('dep-result').innerHTML = '';
}
function switchDep(t) {
  document.querySelectorAll('#m-deposit .tab').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  document.querySelectorAll('#m-deposit .pane').forEach(x => x.classList.toggle('on', x.dataset.pane === t));
}
function renderCryptoGrid() {
  const g = document.getElementById('crypto-grid');
  g.innerHTML = state.depOpts.cryptos.map(c => {
    const ic = CRYPTO_ICONS[c.id] || { sym: '?', name: c.id, net: '' };
    return `<div class="cry" data-c="${c.id}" onclick="selectCrypto('${c.id}')">
      <div class="ic">${ic.sym}</div><div class="nm">${ic.name}</div><div class="net">${ic.net}</div>
    </div>`;
  }).join('');
}
function selectCrypto(id) {
  state.selDep = id;
  document.querySelectorAll('#crypto-grid .cry').forEach(x => x.classList.toggle('on', x.dataset.c === id));
  updateDepPreview();
}
function updateDepPreview() {
  if (!state.selDep || !state.depOpts) return;
  const c = state.depOpts.cryptos.find(x => x.id === state.selDep);
  const amt = parseFloat(document.getElementById('dep-amount').value) || 0;
  const ic = CRYPTO_ICONS[c.id];
  const cryptoAmt = amt ? (amt * 100 / c.rate).toFixed(6) : '—';
  document.getElementById('dep-preview').innerHTML = `Мін. ${state.depOpts.minUah} ₴ · ≈ <b>${cryptoAmt} ${ic.name}</b>`;
}
async function createDeposit() {
  const amount = parseFloat(document.getElementById('dep-amount').value) || 0;
  if (amount < state.depOpts.minUah) { toast('err', '⚠', `Мін. ${state.depOpts.minUah} ₴`); return; }
  try {
    const res = await api('/deposit/create', { method: 'POST', body: { cryptoKind: state.selDep, amount } });
    document.getElementById('dep-result').innerHTML = `
      <div class="warn">⚠ Надсилайте точну суму в мережі <b>${res.net}</b>. Інші мережі не будуть зараховані.</div>
      <div class="addr-block"><div class="lbl">Адреса для депозиту</div>
        <div class="addr-row"><div class="addr" id="wallet-addr">${res.address}</div><button class="copy" onclick="copyAddr()">Копіювати</button></div>
      </div>
      <div class="addr-block"><div class="lbl">Точна сума</div><div style="font-size:16px;font-weight:800">${res.amount} ${res.currency}</div></div>
      <div class="info">✓ Статус оновлюється автоматично. Після 1 підтвердження в мережі (5-15 хв) кошти зарахуються.</div>
      <button class="btn btn-ghost form-btn" onclick="checkDepositStatus(${res.depositId})">Перевірити статус</button>`;
  } catch (e) {
    toast('err', '⚠', 'Помилка створення платежу: ' + (e.body?.message || e.message));
  }
}
function copyAddr() {
  const a = document.getElementById('wallet-addr').textContent;
  navigator.clipboard.writeText(a).then(() => {
    const b = document.querySelector('#m-deposit .copy'); const old = b.textContent;
    b.textContent = '✓ Скопійовано'; b.classList.add('done');
    setTimeout(() => { b.textContent = old; b.classList.remove('done'); }, 1600);
  });
}
async function checkDepositStatus(id) {
  try {
    const d = await api(`/deposit/${id}/status`);
    const map = { pending: 'очікує', confirming: 'підтверджується', finished: 'зараховано ✓', failed: 'помилка' };
    toast(d.status === 'finished' ? 'ok' : 'gold', d.status === 'finished' ? '✓' : '⏱', 'Статус: ' + (map[d.status] || d.status));
    if (d.status === 'finished') { await refreshMe(); closeModal(); }
  } catch { toast('err', '⚠', 'Не вдалось перевірити'); }
}

// ================= WITHDRAW =================
async function openWd() {
  if (!requireAuth()) return;
  openModal('withdraw');
  document.getElementById('wd-balance').textContent = fmt(state.me.balance);
  if (!state.depOpts) state.depOpts = await api('/deposit/options');
  renderWdGrid();
  selectWdCrypto(state.depOpts.cryptos[0].id);
  renderWdHist();
}
function renderWdGrid() {
  const g = document.getElementById('wd-crypto-grid');
  g.innerHTML = state.depOpts.cryptos.map(c => {
    const ic = CRYPTO_ICONS[c.id];
    return `<div class="cry" data-c="${c.id}" onclick="selectWdCrypto('${c.id}')">
      <div class="ic">${ic.sym}</div><div class="nm">${ic.name}</div><div class="net">${ic.net}</div>
    </div>`;
  }).join('');
}
function selectWdCrypto(id) {
  state.selWd = id;
  document.querySelectorAll('#wd-crypto-grid .cry').forEach(x => x.classList.toggle('on', x.dataset.c === id));
  updateWdCalc();
}
function updateWdCalc() {
  const c = state.depOpts.cryptos.find(x => x.id === state.selWd); if (!c) return;
  const amt = parseFloat(document.getElementById('wd-amount').value) || 0;
  const ic = CRYPTO_ICONS[c.id];
  const cryptoAmt = amt ? (amt * 100 / c.rate).toFixed(6) : '0';
  document.getElementById('wd-calc').textContent = `Курс: 1 ${ic.name} ≈ ${(c.rate / 100).toLocaleString('uk-UA')} ₴ · Мін. 1000 ₴ · Отримаєте: ${cryptoAmt} ${ic.name}`;
}
function wdMax() {
  document.getElementById('wd-amount').value = Math.floor(state.me.balance / 100);
  updateWdCalc();
}
async function doWithdraw() {
  const addr = document.getElementById('wd-addr').value.trim();
  const amt = parseFloat(document.getElementById('wd-amount').value) || 0;
  if (!addr) { toast('err', '⚠', 'Введіть адресу гаманця'); return; }
  if (amt < 1000) { toast('err', '⚠', 'Мінімум 1000 ₴'); return; }
  try {
    await api('/withdraw', { method: 'POST', body: { cryptoKind: state.selWd, amount: amt, address: addr } });
    await refreshMe();
    document.getElementById('wd-balance').textContent = fmt(state.me.balance);
    document.getElementById('wd-amount').value = '';
    document.getElementById('wd-addr').value = '';
    renderWdHist();
    toast('ok', '⏱', 'Заявка на вивід прийнята. Обробка 15-60 хв.');
  } catch (e) {
    toast('err', '⚠', e.body?.error === 'insufficient_balance' ? 'Недостатньо коштів' : 'Помилка виводу');
  }
}
async function renderWdHist() {
  try {
    const { withdraws } = await api('/withdraw');
    const wrap = document.getElementById('wd-hist-wrap');
    if (!withdraws.length) { wrap.style.display = 'none'; return; }
    wrap.style.display = 'block';
    document.getElementById('wd-hist').innerHTML = withdraws.slice(0, 5).map(w => {
      const ic = CRYPTO_ICONS[w.cryptoKind];
      const statusMap = {
        pending: ['Обробляється', 'rgba(0,229,255,.15)', 'var(--accent)'],
        processing: ['В роботі', 'rgba(255,201,60,.15)', 'var(--gold)'],
        sent: ['Виплачено', 'rgba(0,210,106,.15)', 'var(--green)'],
        rejected: ['Відхилено', 'rgba(255,61,92,.15)', 'var(--red)']
      }[w.status] || ['—', 'var(--line)', 'var(--muted)'];
      return `<div class="addr-block">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div><div style="font-weight:800">${fmt(w.uahAmount)} → ${w.cryptoAmount} ${ic.name} ${ic.net}</div>
            <div class="lbl" style="margin-top:4px">${new Date(w.createdAt).toLocaleString('uk-UA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div>
          <div style="padding:5px 10px;border-radius:5px;font-size:11px;font-weight:800;background:${statusMap[1]};color:${statusMap[2]};text-transform:uppercase;letter-spacing:.3px">${statusMap[0]}</div>
        </div>
      </div>`;
    }).join('');
  } catch { }
}

// ================= SUPPORT / CHAT =================
async function openSupportChat(preset) {
  if (!requireAuth()) return;
  const p = document.getElementById('chat-panel');
  p.classList.add('open');
  document.getElementById('chat-dot').classList.remove('on');
  // гарантуємо тикет
  if (!state.currentTicketId) {
    try {
      const { tickets } = await api('/support/tickets');
      let openT = tickets.find(t => t.status === 'open');
      if (!openT) {
        const r = await api('/support/tickets', { method: 'POST', body: {} });
        openT = r.ticket;
      }
      state.currentTicketId = openT.id;
      renderChatMessages(openT.messages || []);
    } catch (e) { toast('err', '⚠', 'Не вдалось відкрити чат'); return; }
  }
  const presets = {
    'card-deposit': 'Хочу поповнити рахунок карткою',
    'deposit-check': 'Я зробив депозит у крипті. Коли буде зараховано?',
    'cashback': 'Як працює кешбек 10%?'
  };
  if (preset && presets[preset]) setTimeout(() => askSupport(presets[preset]), 300);
  setTimeout(() => document.getElementById('chat-field').focus(), 100);
}
function closeChat() { document.getElementById('chat-panel').classList.remove('open'); }
function renderChatMessages(msgs) {
  const body = document.getElementById('chat-body'); body.innerHTML = '';
  msgs.forEach(m => appendChatMsg(m.author, m.text, m.createdAt));
  body.scrollTop = body.scrollHeight;
}
function appendChatMsg(author, text, ts) {
  const body = document.getElementById('chat-body');
  const d = document.createElement('div');
  const cls = author === 'user' ? 'user' : (author === 'operator' ? 'op' : 'bot');
  d.className = 'msg ' + cls;
  const now = ts ? new Date(ts) : new Date();
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  d.innerHTML = text + `<div class="t">${hh}:${mm}</div>`;
  body.appendChild(d); body.scrollTop = body.scrollHeight;
}
async function sendChat() {
  const inp = document.getElementById('chat-field');
  const t = inp.value.trim(); if (!t) return;
  inp.value = '';
  appendChatMsg('user', t, Date.now());
  try {
    const r = await api(`/support/tickets/${state.currentTicketId}/messages`, { method: 'POST', body: { text: t } });
    // перезагружаємо лише повідомлення після нашого — бек додає автовідповідь
    const newest = r.ticket.messages.filter(m => m.author !== 'user' || new Date(m.createdAt) > new Date(Date.now() - 2000));
    const last = r.ticket.messages[r.ticket.messages.length - 1];
    if (last && last.author !== 'user') appendChatMsg(last.author, last.text, last.createdAt);
  } catch (e) { toast('err', '⚠', 'Не вдалось надіслати'); }
}
function askSupport(q) { document.getElementById('chat-field').value = q; sendChat(); }

async function renderTickets() {
  const list = document.getElementById('tk-list');
  if (!state.me) {
    list.innerHTML = `<div class="feed-empty"><div class="ic">💬</div><h3>Увійдіть в акаунт</h3><p>Щоб переглядати тикети — зареєструйтесь або увійдіть.</p><button class="btn btn-primary" onclick="openModal('register')">Створити акаунт</button></div>`;
    return;
  }
  try {
    const { tickets } = await api('/support/tickets');
    if (!tickets.length) {
      list.innerHTML = `<div class="feed-empty"><div class="ic">💬</div><h3>Поки немає звернень</h3><p>Створіть нове або відкрийте чат підтримки знизу справа.</p><button class="btn btn-primary" onclick="newTicket()">+ Нове звернення</button></div>`;
      return;
    }
    list.innerHTML = tickets.map(t => `
      <div class="tk-item" onclick="openTicket(${t.id})">
        <div class="l"><div class="n">Звернення №${t.id}</div><div class="p">${(t.messages[t.messages.length - 1]?.text || 'Без повідомлень').replace(/<[^>]+>/g, '').slice(0, 80)}</div></div>
        <div class="r">
          <div class="st ${t.status === 'open' ? 'open' : 'closed'}">${t.status === 'open' ? 'Активне' : 'Закрито'}</div>
          <div class="tm">${new Date(t.createdAt).toLocaleString('uk-UA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
        </div>
      </div>`).join('');
  } catch (e) { console.warn('renderTickets', e); }
}
async function openTicket(id) {
  state.currentTicketId = id;
  try {
    const { tickets } = await api('/support/tickets');
    const t = tickets.find(x => x.id === id);
    if (t) { renderChatMessages(t.messages); document.getElementById('chat-panel').classList.add('open'); }
  } catch { }
}
async function newTicket() {
  if (!requireAuth()) return;
  try {
    const r = await api('/support/tickets', { method: 'POST', body: {} });
    state.currentTicketId = r.ticket.id;
    document.getElementById('chat-panel').classList.add('open');
    renderChatMessages(r.ticket.messages || []);
    renderTickets();
  } catch (e) { toast('err', '⚠', 'Не вдалось створити'); }
}

// ================= SEARCH =================
function onSearch(q) {
  if (!q || !q.trim()) {
    if (state.route === 'sports') renderSports();
    if (state.route === 'home') renderHome();
    if (state.route === 'live') renderLive();
    return;
  }
  const s = q.toLowerCase();
  const found = state.matches.filter(m =>
    m.home.name.toLowerCase().includes(s) ||
    m.away.name.toLowerCase().includes(s) ||
    m.league.toLowerCase().includes(s)
  );
  if (state.route === 'sports') renderMatchFeed('sports-matches', found);
  else if (state.route === 'live') renderMatchFeed('live-matches', found.filter(m => m.live));
  else if (state.route === 'home') renderMatchFeed('home-matches', found);
}

// ================= INIT =================
(async function init() {
  renderBetslip();
  renderSportsList();
  await refreshMe();
  go(location.hash.replace('#', '') || 'home');
  loadMatches();
  setInterval(loadMatches, 30000);
  setInterval(refreshMe, 60000); // sync balance each minute
  window.addEventListener('resize', () => { if (crashCanvas) resizeCrashCanvas(); });
})();
