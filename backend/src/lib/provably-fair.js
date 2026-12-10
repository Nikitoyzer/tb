// Provably-fair RNG: HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}`)
// serverSeed — секрет, розкривається після того як закінчується (ротація)
// Це класична схема, яку юзер може перевірити.
import crypto from 'node:crypto';

export function makeServerSeed() { return crypto.randomBytes(32).toString('hex'); }
export function hashServerSeed(seed) { return crypto.createHash('sha256').update(seed).digest('hex'); }

export function hmac(serverSeed, clientSeed, nonce) {
  return crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest('hex');
}

// Отримати float [0, 1) з хеша
export function hashFloat(h, offset = 0) {
  const slice = h.substring(offset * 8, offset * 8 + 8);
  return parseInt(slice, 16) / 0xffffffff;
}

// --- Slot: 3×3 reels ---
const SYMS = ['🍒','🍋','🍊','🍇','🔔','⭐','💎','7️⃣'];
const WT   = [32, 24, 20, 14, 8, 5, 3, 2];
const PAY  = { '🍒':2, '🍋':3, '🍊':4, '🍇':6, '🔔':8, '⭐':10, '💎':20, '7️⃣':50 };

function pickSym(r) {
  const tot = WT.reduce((a,b)=>a+b, 0);
  let x = r * tot;
  for (let i = 0; i < SYMS.length; i++) { x -= WT[i]; if (x <= 0) return SYMS[i]; }
  return SYMS[0];
}

export function spinSlot(serverSeed, clientSeed, nonce, bet) {
  const h = hmac(serverSeed, clientSeed, nonce);
  const grid = [[0,0,0],[0,0,0],[0,0,0]];
  for (let r = 0; r < 3; r++)
    for (let row = 0; row < 3; row++)
      grid[r][row] = pickSym(hashFloat(h, r * 3 + row));
  const lines = [
    [grid[0][0],grid[1][0],grid[2][0]],
    [grid[0][1],grid[1][1],grid[2][1]],
    [grid[0][2],grid[1][2],grid[2][2]],
    [grid[0][0],grid[1][1],grid[2][2]],
    [grid[0][2],grid[1][1],grid[2][0]]
  ];
  let payout = 0;
  lines.forEach(l => { if (l[0] === l[1] && l[1] === l[2]) payout += bet * PAY[l[0]] / 5; });
  return { grid, payout: Math.round(payout) };
}

// --- Crash: геометричний розподіл з 3% house edge ---
export function crashPoint(serverSeed, clientSeed, nonce) {
  const h = hmac(serverSeed, clientSeed, nonce);
  if (hashFloat(h, 0) < 0.01) return 1.00; // 1% insta-bust
  const r = hashFloat(h, 1);
  return Math.max(1.01, Math.floor(100 * (0.99 / (1 - r))) / 100);
}

// --- Mines: layout + множники ---
export function minesLayout(serverSeed, clientSeed, nonce, mines) {
  const idxs = Array.from({length: 25}, (_, i) => i);
  const h = hmac(serverSeed, clientSeed, nonce);
  // Fisher-Yates з хеш-похідними
  for (let i = idxs.length - 1; i > 0; i--) {
    const j = Math.floor(hashFloat(h, i % 8) * (i + 1));
    [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
  }
  const layout = Array(25).fill('g');
  for (let i = 0; i < mines; i++) layout[idxs[i]] = 'm';
  return layout;
}

export function minesMult(mines, picks) {
  let m = 1; const safe = 25 - mines;
  for (let k = 0; k < picks; k++) m *= (25 - k) / (safe - k);
  return m * 0.97; // 3% edge
}

export { SYMS, PAY };
