# TheBet

Live-крипто букмекер та казино. Моноподаток: Fastify API + статичний фронт + SQLite (локально) / Postgres (продакшен).

## Фічі
- Авторизація з JWT + bcrypt
- Депозит через **NOWPayments non-custodial** (без KYC) — крипта прилітає прямо на твої гаманці
- Депозит карткою — через саппорт з ручним зарахуванням з адмінки
- Виводи крипти (інвойс в саппорт → ручна обробка оператором)
- Спорт live-коефи — проксі до [The Odds API](https://the-odds-api.com/) + ESPN scoreboard (безкоштовно)
- Купон одинар / експрес
- Казино: Neon Reels (3×3 слот), Rocket Crash, Mines — provably-fair RNG
- Саппорт-чат з тикетами (Обращення №N)
- Адмін-панель оператора — зарахування, виплати, тикети

## Старт локально

```powershell
cd backend
Copy-Item .env.example .env
# відредагуй .env — вставити секрети
npm install
npx prisma migrate dev --name init
npm run dev
```

Відкрий `http://localhost:3000`.

## Деплой на Railway

Див. [DEPLOY.md](./DEPLOY.md).

## Структура

```
thebet/
├── backend/          Fastify API
│   ├── src/
│   │   ├── server.js
│   │   ├── config.js
│   │   ├── plugins/   db, auth, cors
│   │   ├── routes/    auth, user, deposit, withdraw, bets, casino, sports, support, admin, webhook
│   │   └── lib/       nowpayments, odds-cache, provably-fair
│   ├── prisma/       schema.prisma
│   └── public/       статика — index.html, admin.html
├── railway.toml
└── docker-compose.yml   (для локального Postgres якщо треба)
```

## Безпека
- JWT в HttpOnly cookie
- bcrypt(12) для паролів
- Rate limit на auth/deposit/withdraw ендпоінти
- HMAC-SHA512 верифікація NOWPayments webhook (`x-nowpayments-sig`)
- Prisma = параметризовані запити = anti SQL-injection
- CORS whitelist
- Нічого критичного в localStorage — токени серверні
