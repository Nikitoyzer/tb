# TheBet — Деплой на Railway

Повний покроковий guide. Від "є код" до "сайт на домені приймає крипто-депозити".

---

## 0. Перед початком

Переконайся що є:
- [ ] GitHub акаунт
- [ ] Railway акаунт (railway.app — login через GitHub)
- [ ] NowPayments акаунт (вже є) з доданими payout-wallets
- [ ] (опційно) домен на Namecheap / Cloudflare / будь-де

---

## 1. Згенерувати НОВИЙ NowPayments API key та IPN secret

**Старий ключ `0dc58ea7-...` був у чаті — його треба відкликати.**

1. Зайди: https://account.nowpayments.io/store-settings#api-keys
2. Видали старий ключ → "Create new key" → скопіюй новий (це робиться ОДИН РАЗ, запиши)
3. Відкрий вкладку IPN: https://account.nowpayments.io/store-settings#ipn
4. "Generate IPN Secret" → скопіюй
5. В полі "IPN callback URL" вкажи: `https://<твій-railway-домен>/api/webhook/nowpayments`
   (домен дізнаєшся після кроку 4 нижче; поки встав `https://example.com` — потім зміниш)

---

## 2. Запушити код на GitHub

```powershell
cd C:\Users\nmkor\Desktop\thebet
git init
git branch -M main
git add .
git status   # перевір що .env НЕ в списку!
git commit -m "Initial TheBet platform"
```

Створи приватне репо на github.com → New repository → `thebet` → **Private** → без README.

```powershell
git remote add origin https://github.com/<ТІЙ-USERNAME>/thebet.git
git push -u origin main
```

---

## 3. Створити проект у Railway

1. https://railway.app → New Project → "Deploy from GitHub repo"
2. Обери `thebet` репо
3. Railway прочитає `railway.toml` і візьме `backend/Dockerfile`
4. Білд стартує автоматично

---

## 4. Додати Postgres

1. У проекті Railway → "+ New" → "Database" → "Add PostgreSQL"
2. Railway створить сервіс `Postgres` і автоматично додасть `DATABASE_URL` змінну до твого сервіса
3. Переконайся що вона підтягнулась: Settings → Variables → побачиш `DATABASE_URL` типу `${{Postgres.DATABASE_URL}}`

---

## 5. Додати решту ENV-змінних

Variables tab → "New Variable" → додати:

```
NODE_ENV=production
PORT=3000
JWT_SECRET=<встав рядок з backend/.env>
COOKIE_SECRET=<встав рядок з backend/.env>
NOWPAYMENTS_API_KEY=<новий з кроку 1>
NOWPAYMENTS_IPN_SECRET=<новий з кроку 1>
ODDS_API_KEY=688e230f81d2093bcc5d0de2e491a3f4
APISPORTS_KEY=286e3be03ada419969a15f93824f9b2c
FOOTBALLDATA_KEY=20e4974446d94da4962483af601fbb7e
ADMIN_EMAIL=nikitoyzertv@gmail.com
```

Залиш `PUBLIC_URL` і `ALLOWED_ORIGINS` пустими поки що — заповниш після кроку 6.

---

## 6. Отримати публічний URL

1. Settings → Networking → Public Networking → "Generate Domain"
2. Railway дасть щось типу `thebet-production-xyz.up.railway.app`
3. Повернись у Variables → додай:

```
PUBLIC_URL=https://thebet-production-xyz.up.railway.app
ALLOWED_ORIGINS=https://thebet-production-xyz.up.railway.app
```

4. Railway перезапустить сервіс автоматично

---

## 7. Оновити IPN callback у NowPayments

1. https://account.nowpayments.io/store-settings#ipn
2. В "IPN callback URL" встав: `https://thebet-production-xyz.up.railway.app/api/webhook/nowpayments`
3. Save

---

## 8. Перший логін і зробити себе адміном

1. Відкрий `https://thebet-production-xyz.up.railway.app`
2. "Увійти" → "Реєстрація" → email `nikitoyzertv@gmail.com` + логін + пароль
3. У Railway → Service → "..." → "Run command":
   ```
   npm run seed
   ```
   Це промотує твій акаунт до `role=admin`
4. Відкрий `https://thebet-production-xyz.up.railway.app/admin.html` — має пустити

---

## 9. (Опційно) Підключити власний домен

**Railway бік:**
1. Settings → Networking → "Custom Domain" → введи `thebet.ua` (або який ти купив)
2. Railway покаже CNAME-запис типу `cname.railway.app`

**У реєстратора домену (Namecheap / Cloudflare):**
1. DNS → Add CNAME запис:
   - Host: `@` (або `www`)
   - Target: `cname.railway.app`
   - TTL: Automatic
2. Чекаєш 5-30 хв на пропагацію DNS

**Повертаєшся в Railway Variables:**
```
PUBLIC_URL=https://thebet.ua
ALLOWED_ORIGINS=https://thebet.ua,https://www.thebet.ua
```

І оновити IPN callback у NowPayments на новий домен.

---

## 10. Перевірка перед релізом

- [ ] Відкрив сайт, бачу лого
- [ ] Реєстрація працює → модалка закривається, зверху бачу баланс
- [ ] Логін працює (вийти/зайти)
- [ ] Спорт-фід показує реальні матчі (не тільки sинтетичні 2.00)
- [ ] "Поповнити" → обираю USDT TRC-20 → отримую реальну адресу NowPayments (НЕ твою власну!)
- [ ] Відправив 1 USDT з свого Trust Wallet → через ~2-5 хв баланс +45 ₴ (підтвердження в адмінці)
- [ ] /admin.html відкривається, видно мій депозит і юзера
- [ ] Поставив тестову ставку на спорт → списалось з балансу, в "Мої ставки" з'явилась
- [ ] Казино: крутнув слот → списались/додалися кошти
- [ ] Support: створив тикет → в адмінці бачу його

---

## 11. Моніторинг

**Railway логи:** Service → Deployments → Latest → View Logs

**NowPayments webhook debug:** якщо депозит не зараховується:
1. Перевір чи callback URL правильний
2. Дивись логи Railway під час тестового депозиту
3. NowPayments має "IPN activity" на сторінці магазину

---

## 12. Важливо для реального запуску

**Що треба донастроїти для реальних гравців:**

1. **Age gate (18+) modal** — при першому вході показувати
2. **Terms & Conditions / Privacy** — додати сторінки
3. **Responsible gambling link** — футер
4. **Backup Postgres** — Railway → Postgres → "Backups" (щоденні)
5. **Моніторинг помилок** — додай Sentry (sentry.io, free 5k events/міс)
6. **Cloudflare перед Railway** — DDoS захист, WAF, free
7. **2FA для admin** — свій email з 2FA в gmail вже страхує
8. **Email верифікація при реєстрації** — через Resend / Mailgun

---

## Troubleshooting

**"Prisma can't reach database"**
→ Перевір що `DATABASE_URL` є в Variables. Railway додає автоматично, якщо Postgres сервіс linked.

**"CORS blocked"**
→ Додай свій домен в `ALLOWED_ORIGINS` (кома-розділений список).

**"Webhook signature invalid"**
→ `NOWPAYMENTS_IPN_SECRET` має точно збігатися з тим що в NowPayments store-settings.

**Залишилось питання?**
→ напиши в support chat на самому сайті :)
