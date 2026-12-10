// API-Football fallback для коефів. Один запит /odds?date= + один /fixtures?date=
// віддає всі матчі дня з h2h/totals/spreads у форматі, сумісному з Odds API.
import { config } from '../config.js';

const BASE = 'https://v3.football.api-sports.io';

async function apRequest(path) {
  if (!config.apiSportsKey) return null;
  const r = await fetch(`${BASE}${path}`, {
    headers: { 'x-apisports-key': config.apiSportsKey }
  });
  if (!r.ok) return null;
  const j = await r.json();
  if (j.errors && (Array.isArray(j.errors) ? j.errors.length : Object.keys(j.errors).length)) {
    return null;
  }
  return j.response || [];
}

function parseOdd(v) { const n = parseFloat(v); return isFinite(n) ? n : null; }

// Перетворює bet "Goals Over/Under" → outcomes у форматі Odds API
function normalizeTotals(bet, homeName, awayName) {
  const outcomes = [];
  for (const v of (bet.values || [])) {
    const parts = v.value.split(' '); // "Over 2.5" / "Under 2.5"
    if (parts.length < 2) continue;
    const side = parts[0]; const point = parseFloat(parts[1]);
    const odd = parseOdd(v.odd);
    if (!odd || !isFinite(point)) continue;
    outcomes.push({ name: side, price: odd, point });
  }
  return outcomes.length ? { key: 'totals', outcomes } : null;
}

// Asian Handicap → spreads
function normalizeSpreads(bet, homeName, awayName) {
  const outcomes = [];
  for (const v of (bet.values || [])) {
    // "Home -0.5" / "Away +1"
    const m = v.value.match(/^(Home|Away)\s+([+-]?\d+(\.\d+)?)/);
    if (!m) continue;
    const side = m[1]; const point = parseFloat(m[2]);
    const odd = parseOdd(v.odd);
    if (!odd || !isFinite(point)) continue;
    outcomes.push({ name: side === 'Home' ? homeName : awayName, price: odd, point });
  }
  return outcomes.length ? { key: 'spreads', outcomes } : null;
}

// Match Winner → h2h
function normalizeH2H(bet, homeName, awayName) {
  const outcomes = [];
  for (const v of (bet.values || [])) {
    const odd = parseOdd(v.odd);
    if (!odd) continue;
    let name = v.value;
    if (name === 'Home') name = homeName;
    else if (name === 'Away') name = awayName;
    outcomes.push({ name, price: odd });
  }
  return outcomes.length ? { key: 'h2h', outcomes } : null;
}

// Повертає масив у форматі Odds API: [{ home_team, away_team, bookmakers: [{ markets: [...] }] }]
export async function fetchApiFootballOdds(dateStr) {
  const [fixtures, oddsResp] = await Promise.all([
    apRequest(`/fixtures?date=${dateStr}`),
    apRequest(`/odds?date=${dateStr}&bookmaker=8`) // Bet365
  ]);
  if (!fixtures || !oddsResp) return [];

  // map fixture.id → { home, away }
  const teams = new Map();
  for (const f of fixtures) {
    teams.set(f.fixture.id, {
      home: f.teams.home.name,
      away: f.teams.away.name
    });
  }

  const out = [];
  for (const item of oddsResp) {
    const t = teams.get(item.fixture.id);
    if (!t) continue;
    const bm = item.bookmakers?.[0];
    if (!bm) continue;

    const markets = [];
    for (const bet of (bm.bets || [])) {
      if (bet.name === 'Match Winner') {
        const mk = normalizeH2H(bet, t.home, t.away); if (mk) markets.push(mk);
      } else if (bet.name === 'Goals Over/Under') {
        const mk = normalizeTotals(bet, t.home, t.away); if (mk) markets.push(mk);
      } else if (bet.name === 'Asian Handicap') {
        const mk = normalizeSpreads(bet, t.home, t.away); if (mk) markets.push(mk);
      }
    }
    if (!markets.length) continue;

    out.push({
      home_team: t.home,
      away_team: t.away,
      bookmakers: [{ key: 'bet365', title: 'Bet365', markets }]
    });
  }
  return out;
}
