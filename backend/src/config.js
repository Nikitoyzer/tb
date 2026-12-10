// Централізована конфіга. Все через env — ніяких хардкодів секретів.
import 'dotenv/config';

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || '3000'}`,

  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  cookieSecret: process.env.COOKIE_SECRET || 'dev-only-change-me-cookie',

  databaseUrl: process.env.DATABASE_URL,

  nowpayments: {
    apiKey: process.env.NOWPAYMENTS_API_KEY,
    ipnSecret: process.env.NOWPAYMENTS_IPN_SECRET,
    baseUrl: 'https://api.nowpayments.io/v1'
  },

  oddsApiKey: process.env.ODDS_API_KEY,
  apiSportsKey: process.env.APISPORTS_KEY,
  footballDataKey: process.env.FOOTBALLDATA_KEY,

  adminEmail: process.env.ADMIN_EMAIL,

  // Ліміти та бізнес-правила
  limits: {
    minDepositUah: 500 * 100,     // 500 ₴ у копійках
    minWithdrawUah: 1000 * 100,   // 1000 ₴
    minBetUah: 10 * 100,          // 10 ₴
    maxBetUah: 500000 * 100,      // 500 000 ₴
    bonusMaxUah: 10000 * 100,     // стеля вітального бонусу +100%
    wagerMultiplier: 30           // відіграш бонусу
  },

  // Крипто довідник
  cryptos: {
    usdt_trc20: { name: 'USDT', net: 'TRC-20', npCode: 'usdttrc20', rate: 4500 },  // 1 USDT = 45 ₴ (копійки)
    usdt_erc20: { name: 'USDT', net: 'ERC-20', npCode: 'usdterc20', rate: 4500 },
    usdc_erc20: { name: 'USDC', net: 'ERC-20', npCode: 'usdcerc20', rate: 4500 },
    btc:        { name: 'BTC',  net: 'Bitcoin', npCode: 'btc',     rate: 280000000 }, // 1 BTC = 2 800 000 ₴
    eth:        { name: 'ETH',  net: 'ERC-20', npCode: 'eth',      rate: 15000000 },
    ltc:        { name: 'LTC',  net: 'Litecoin', npCode: 'ltc',    rate: 450000 },
    bch:        { name: 'BCH',  net: 'Bitcoin Cash', npCode: 'bch', rate: 2500000 }
  }
};

export function assertProd() {
  if (config.env !== 'production') return;
  const required = ['JWT_SECRET', 'COOKIE_SECRET', 'NOWPAYMENTS_API_KEY', 'NOWPAYMENTS_IPN_SECRET'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) {
    console.error('Missing required env vars in production:', missing.join(', '));
    process.exit(1);
  }
}
