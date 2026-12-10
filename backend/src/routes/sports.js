// Проксі до ESPN scoreboard + The Odds API + API-Football (fallback) з in-memory кешем.
// Клієнт ходить сюди, API-ключі ніколи не йдуть в браузер.
import { config } from '../config.js';
import { fetchApiFootballOdds } from '../lib/apifootball.js';

// Два різні TTL: ESPN безлімітний, Odds API free = 500 req/міс
const ESPN_TTL = 30_000;         // 30 сек — live рахунки оновлюються
const ODDS_TTL = 15 * 60_000;    // 15 хв — заощадити квоту Odds API
const cache = new Map(); // key -> { ts, data }

// ESPN scoreboard URLs + мульти-ключі The Odds API для різних ліг у межах одного спорту.
// Розширене покриття: 25+ футбольних ліг, Euroleague, NCAAB/NCAAF, Big Bash, NRL, WNBA, AHL.
const SPORT_URLS = {
  soccer: {
    espn: 'soccer/all',
    oddsKeys: [
      // Топ-5 Європи + єврокубки
      'soccer_epl', 'soccer_germany_bundesliga', 'soccer_spain_la_liga', 'soccer_italy_serie_a', 'soccer_france_ligue_one',
      'soccer_uefa_champs_league', 'soccer_uefa_europa_league', 'soccer_uefa_europa_conference_league', 'soccer_uefa_nations_league',
      // Нижчі ліги Англії
      'soccer_efl_champ', 'soccer_england_league1', 'soccer_england_league2', 'soccer_england_efl_cup',
      // Інші європейські
      'soccer_netherlands_eredivisie', 'soccer_portugal_primeira_liga', 'soccer_belgium_first_div',
      'soccer_turkey_super_league', 'soccer_greece_super_league', 'soccer_austria_bundesliga',
      'soccer_switzerland_superleague', 'soccer_spl', 'soccer_poland_ekstraklasa',
      'soccer_germany_bundesliga2', 'soccer_italy_serie_b', 'soccer_spain_segunda_division',
      'soccer_france_ligue_two', 'soccer_norway_eliteserien',
      // Азія + Америка + Океанія
      'soccer_usa_mls', 'soccer_mexico_ligamx', 'soccer_argentina_primera_division',
      'soccer_japan_j_league', 'soccer_korea_kleague1', 'soccer_saudi_arabia_pro_league',
      'soccer_australia_aleague'
    ],
    hasDraw: true
  },
  basketball: { espn: 'basketball/nba',           oddsKeys: ['basketball_nba', 'basketball_euroleague', 'basketball_nbl'], hasDraw: false },
  hockey:     { espn: 'hockey/nhl',               oddsKeys: ['icehockey_nhl', 'icehockey_sweden_hockey_league', 'icehockey_ahl', 'icehockey_liiga'], hasDraw: true  },
  football:   { espn: 'football/nfl',             oddsKeys: ['americanfootball_nfl'],  hasDraw: false },
  baseball:   { espn: 'baseball/mlb',             oddsKeys: ['baseball_mlb'],          hasDraw: false },
  mma:        { espn: 'mma/ufc',                  oddsKeys: ['mma_mixed_martial_arts'], hasDraw: false },
  boxing:     { espn: 'boxing/boxing',            oddsKeys: ['boxing_boxing'],         hasDraw: false },
  tennis:     { espn: 'tennis/atp',               oddsKeys: [],                        hasDraw: false },
  ncaaf:      { espn: 'football/college-football', oddsKeys: ['americanfootball_ncaaf', 'americanfootball_ncaaf_fcs'], hasDraw: false },
  ncaab:      { espn: 'basketball/mens-college-basketball', oddsKeys: ['basketball_ncaab', 'basketball_wncaab'], hasDraw: false },
  cricket:    { espn: 'cricket/8048',             oddsKeys: ['cricket_big_bash', 'cricket_international_t20'], hasDraw: true },
  aussie:     { espn: 'aussie-football/afl',      oddsKeys: ['aussierules_afl'],       hasDraw: true },
  rugby:      { espn: 'rugby/164205',             oddsKeys: ['rugbyleague_nrl'],       hasDraw: true },
  handball:   { espn: 'handball/11',              oddsKeys: ['handball_germany_bundesliga'], hasDraw: true }
};

async function fetchJSON(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.json();
}

async function fetchESPN(path) {
  const key = 'espn:' + path;
  const c = cache.get(key);
  if (c && Date.now() - c.ts < ESPN_TTL) return c.data;
  try {
    const j = await fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard`);
    cache.set(key, { ts: Date.now(), data: j });
    return j;
  } catch (e) {
    return c?.data || { events: [] };
  }
}

async function fetchOdds(sportKey) {
  if (!config.oddsApiKey || !sportKey) return [];
  const key = 'odds:' + sportKey;
  const c = cache.get(key);
  if (c && Date.now() - c.ts < ODDS_TTL) return c.data;
  try {
    const j = await fetchJSON(
      `https://api.the-odds-api.com/v4/sports/${sportKey}/odds/?apiKey=${config.oddsApiKey}&regions=us,eu,uk&markets=h2h,totals,spreads&oddsFormat=decimal`
    );
    cache.set(key, { ts: Date.now(), data: j });
    return j;
  } catch (e) {
    return c?.data || [];
  }
}

// API-Football fallback — today + tomorrow (нічні матчі часто йдуть на UTC-наступний день)
async function fetchApiFootballFallback() {
  if (!config.apiSportsKey) return [];
  const key = 'apifootball:odds';
  const c = cache.get(key);
  if (c && Date.now() - c.ts < ODDS_TTL) return c.data;
  try {
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 86_400_000);
    const d1 = today.toISOString().slice(0, 10);
    const d2 = tomorrow.toISOString().slice(0, 10);
    const [a, b] = await Promise.all([fetchApiFootballOdds(d1), fetchApiFootballOdds(d2)]);
    const data = [...a, ...b];
    cache.set(key, { ts: Date.now(), data });
    return data;
  } catch (e) {
    return c?.data || [];
  }
}

function normalizeESPN(e, sportId, hasDraw, fallbackLeague) {
  const comp = e.competitions?.[0] || {};
  const cmp = comp.competitors || [];
  const home = cmp.find(x => x.homeAway === 'home') || cmp[0] || {};
  const away = cmp.find(x => x.homeAway === 'away') || cmp[1] || {};
  const st = e.status || {};
  const type = st.type || {};
  const live = type.state === 'in';
  const done = type.state === 'post';
  // Назва ліги: altGameNote > notes.headline > scoreboard-level > fallback
  const altNote = (comp.altGameNote || '').split(',')[0].trim();
  const headlineNote = comp.notes?.[0]?.headline || '';
  const leagueName = e.league?.name || altNote || headlineNote || comp.leagueName || fallbackLeague || sportId;
  return {
    id: String(e.id),
    sport: sportId,
    league: leagueName,
    home: { name: home.team?.displayName || '—', short: home.team?.shortDisplayName || home.team?.abbreviation, logo: home.team?.logo, score: home.score },
    away: { name: away.team?.displayName || '—', short: away.team?.shortDisplayName || away.team?.abbreviation, logo: away.team?.logo, score: away.score },
    live, done, hasDraw,
    status: type.state,
    statusText: type.shortDetail || type.description,
    date: e.date
  };
}

function attachOdds(matches, oddsList) {
  oddsList.forEach(o => {
    const home = o.home_team, away = o.away_team;
    const m = matches.find(x =>
      (x.home.name === home || x.home.short === home) &&
      (x.away.name === away || x.away.short === away)
    );
    if (!m || !o.bookmakers?.length) return;

    // Шукаємо перший букмекер з h2h / totals / spreads (різні букмекери можуть покривати різні ринки)
    const findMarket = (key) => {
      for (const bk of o.bookmakers) {
        const mk = (bk.markets || []).find(mm => mm.key === key);
        if (mk) return mk;
      }
      return null;
    };

    // H2H (main)
    const h2h = findMarket('h2h');
    if (h2h) {
      const out = {};
      h2h.outcomes.forEach(oc => {
        if (oc.name === home) out.home = oc.price;
        else if (oc.name === away) out.away = oc.price;
        else if (oc.name === 'Draw') out.draw = oc.price;
      });
      m.odds = out;
    }

    // Totals (over/under) — усі лінії
    const totals = findMarket('totals');
    if (totals) {
      const byPoint = {};
      totals.outcomes.forEach(oc => {
        if (!byPoint[oc.point]) byPoint[oc.point] = { point: oc.point };
        if (oc.name === 'Over') byPoint[oc.point].over = oc.price;
        else if (oc.name === 'Under') byPoint[oc.point].under = oc.price;
      });
      m.totals = Object.values(byPoint)
        .filter(x => x.over && x.under)
        .sort((a, b) => a.point - b.point);
    }

    // Spreads (фора/handicap)
    const spreads = findMarket('spreads');
    if (spreads) {
      const byPoint = {};
      spreads.outcomes.forEach(oc => {
        const pt = Math.abs(oc.point);
        if (!byPoint[pt]) byPoint[pt] = { point: pt };
        if (oc.name === home) { byPoint[pt].home = oc.price; byPoint[pt].homePoint = oc.point; }
        else if (oc.name === away) { byPoint[pt].away = oc.price; byPoint[pt].awayPoint = oc.point; }
      });
      m.spreads = Object.values(byPoint)
        .filter(x => x.home && x.away)
        .sort((a, b) => a.point - b.point);
    }
  });
}

function synthOdds(m) {
  const base = m.live
    ? { home: 2.0, draw: 3.2, away: 2.5 }
    : { home: 2.0, draw: 3.4, away: 2.0 };
  const h = parseInt(m.home.score) || 0, a = parseInt(m.away.score) || 0;
  if (m.live) {
    const diff = h - a;
    if (diff > 0) { base.home = Math.max(1.15, 2.0 - diff * 0.3); base.away = 2.5 + diff * 0.5; }
    else if (diff < 0) { base.away = Math.max(1.15, 2.5 + diff * 0.3); base.home = 2.0 - diff * 0.5; }
  }
  if (!m.hasDraw) delete base.draw;
  return base;
}

export default async function sportsRoutes(app) {

  app.get('/matches', async (req) => {
    const { sport } = req.query;
    const sports = sport && sport !== 'all'
      ? (SPORT_URLS[sport] ? [[sport, SPORT_URLS[sport]]] : [])
      : Object.entries(SPORT_URLS);

    const all = await Promise.all(sports.map(async ([sid, info]) => {
      const scoreboard = await fetchESPN(info.espn);
      const sbLeague = scoreboard.leagues?.[0]?.name;
      const normalized = (scoreboard.events || []).map(e => normalizeESPN(e, sid, info.hasDraw, sbLeague));
      // Primary: The Odds API
      const oddsLists = await Promise.allSettled((info.oddsKeys || []).map(k => fetchOdds(k)));
      for (const r of oddsLists) {
        if (r.status === 'fulfilled') attachOdds(normalized.filter(m => !m.odds), r.value);
      }
      // Fallback: API-Football — тільки для футболу, якщо після Odds API лишились матчі без коефів
      if (sid === 'soccer' && normalized.some(m => !m.odds)) {
        const fallback = await fetchApiFootballFallback();
        attachOdds(normalized.filter(m => !m.odds), fallback);
      }
      // Last resort: synthetic
      normalized.forEach(m => { if (!m.odds) m.odds = synthOdds(m); });
      return normalized;
    }));

    return { matches: all.flat() };
  });

  app.get('/match/:id', async (req, reply) => {
    const id = req.params.id;
    // Переглядаємо кеш — щонайменше одна відповідь має містити цей матч
    for (const entry of cache.values()) {
      const ev = entry.data?.events?.find(e => String(e.id) === id);
      if (ev) {
        // Знайти спорт за leagueName / slug — досить простого пошуку по URL кешу
        return { event: ev };
      }
    }
    return reply.code(404).send({ error: 'not_found' });
  });
}

export { SPORT_URLS, fetchESPN, fetchOdds, attachOdds, synthOdds, normalizeESPN };
