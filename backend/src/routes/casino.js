// Казино-ендпоінти. ВАЖЛИВО: RNG і виплати обчислюються на сервері.
// Клієнт тільки отримує результат і малює анімацію. Так неможливо накрутити.
import crypto from 'node:crypto';
import { spinSlot, crashPoint, minesLayout, minesMult, makeServerSeed, hashServerSeed } from '../lib/provably-fair.js';

// В пам'яті — активні раунди crash і mines per user
const activeCrash = new Map();
const activeMines = new Map();

async function debit(app, uid, amountCents) {
  return app.prisma.$transaction(async (tx) => {
    const u = await tx.user.findUnique({ where: { id: uid } });
    if (u.balance < amountCents) return null;
    await tx.user.update({ where: { id: uid }, data: { balance: { decrement: amountCents } } });
    return u.balance - amountCents;
  });
}

async function credit(app, uid, amountCents) {
  return app.prisma.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id: uid }, data: { balance: { increment: amountCents } } });
    return u.balance;
  });
}

async function nextNonce(app, uid, game) {
  const c = await app.prisma.casinoBet.count({ where: { userId: uid, game } });
  return c + 1;
}

export default async function casinoRoutes(app) {

  // ========== SLOT ==========
  app.post('/slot/spin', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['bet'], properties: { bet: { type: 'number', minimum: 10, maximum: 500000 } } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    const betCents = Math.round(req.body.bet * 100);
    const bal = await debit(app, uid, betCents);
    if (bal === null) return reply.code(400).send({ error: 'insufficient_balance' });

    const serverSeed = makeServerSeed();
    const clientSeed = crypto.randomBytes(8).toString('hex');
    const nonce = await nextNonce(app, uid, 'slot');
    const { grid, payout } = spinSlot(serverSeed, clientSeed, nonce, betCents);

    if (payout > 0) await credit(app, uid, payout);

    const final = await app.prisma.user.findUnique({ where: { id: uid } });
    await app.prisma.casinoBet.create({
      data: {
        userId: uid, game: 'slot', stake: betCents, payout, serverSeed, clientSeed, nonce,
        resultJson: JSON.stringify({ grid })
      }
    });
    return { grid, payout, serverSeedHash: hashServerSeed(serverSeed), serverSeed, clientSeed, nonce, balance: final.balance };
  });

  // ========== CRASH ==========
  app.post('/crash/bet', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['bet'], properties: { bet: { type: 'number', minimum: 10, maximum: 500000 } } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    if (activeCrash.has(uid)) return reply.code(400).send({ error: 'round_in_progress' });
    const betCents = Math.round(req.body.bet * 100);
    const bal = await debit(app, uid, betCents);
    if (bal === null) return reply.code(400).send({ error: 'insufficient_balance' });

    const serverSeed = makeServerSeed();
    const clientSeed = crypto.randomBytes(8).toString('hex');
    const nonce = await nextNonce(app, uid, 'crash');
    const bust = crashPoint(serverSeed, clientSeed, nonce);
    const round = { serverSeed, clientSeed, nonce, bust, bet: betCents, started: Date.now() };
    activeCrash.set(uid, round);

    return { roundId: nonce, serverSeedHash: hashServerSeed(serverSeed), balance: bal };
  });

  app.post('/crash/cashout', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['multiplier'], properties: { multiplier: { type: 'number', minimum: 1.01, maximum: 10000 } } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    const round = activeCrash.get(uid);
    if (!round) return reply.code(400).send({ error: 'no_round' });
    const requested = req.body.multiplier;
    // Валідуємо за часом: 1 сек реального часу = 1.08× (e^0.08)
    const elapsed = (Date.now() - round.started) / 1000;
    const servMult = Math.pow(Math.E, 0.08 * elapsed);
    const effective = Math.min(requested, servMult);

    activeCrash.delete(uid);
    if (effective >= round.bust) {
      // bust
      await app.prisma.casinoBet.create({
        data: {
          userId: uid, game: 'crash', stake: round.bet, payout: 0,
          serverSeed: round.serverSeed, clientSeed: round.clientSeed, nonce: round.nonce,
          resultJson: JSON.stringify({ bust: round.bust, cashedAt: effective, won: false })
        }
      });
      const u = await app.prisma.user.findUnique({ where: { id: uid } });
      return { won: false, bust: round.bust, serverSeed: round.serverSeed, balance: u.balance };
    }
    const payout = Math.round(round.bet * effective);
    await credit(app, uid, payout);
    await app.prisma.casinoBet.create({
      data: {
        userId: uid, game: 'crash', stake: round.bet, payout,
        serverSeed: round.serverSeed, clientSeed: round.clientSeed, nonce: round.nonce,
        resultJson: JSON.stringify({ bust: round.bust, cashedAt: effective, won: true })
      }
    });
    const u = await app.prisma.user.findUnique({ where: { id: uid } });
    return { won: true, cashedAt: effective, bust: round.bust, payout, serverSeed: round.serverSeed, balance: u.balance };
  });

  // Авто-експайр раундів що залишились
  setInterval(async () => {
    const now = Date.now();
    for (const [uid, r] of activeCrash) {
      // якщо більше 30 сек — вважаємо bust
      if (now - r.started > 30000) {
        activeCrash.delete(uid);
        try {
          await app.prisma.casinoBet.create({
            data: {
              userId: uid, game: 'crash', stake: r.bet, payout: 0,
              serverSeed: r.serverSeed, clientSeed: r.clientSeed, nonce: r.nonce,
              resultJson: JSON.stringify({ bust: r.bust, cashedAt: null, won: false, expired: true })
            }
          });
        } catch {}
      }
    }
  }, 10000);

  // ========== MINES ==========
  app.post('/mines/start', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['bet', 'mines'], properties: {
      bet: { type: 'number', minimum: 10, maximum: 500000 },
      mines: { type: 'integer', enum: [1, 3, 5, 7, 10] }
    } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    if (activeMines.has(uid)) return reply.code(400).send({ error: 'round_in_progress' });
    const betCents = Math.round(req.body.bet * 100);
    const mines = req.body.mines;
    const bal = await debit(app, uid, betCents);
    if (bal === null) return reply.code(400).send({ error: 'insufficient_balance' });

    const serverSeed = makeServerSeed();
    const clientSeed = crypto.randomBytes(8).toString('hex');
    const nonce = await nextNonce(app, uid, 'mines');
    const layout = minesLayout(serverSeed, clientSeed, nonce, mines);
    activeMines.set(uid, { serverSeed, clientSeed, nonce, bet: betCents, mines, layout, picks: [], revealed: Array(25).fill(false) });
    return { roundId: nonce, serverSeedHash: hashServerSeed(serverSeed), mines, balance: bal };
  });

  app.post('/mines/pick', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['index'], properties: { index: { type: 'integer', minimum: 0, maximum: 24 } } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    const r = activeMines.get(uid);
    if (!r) return reply.code(400).send({ error: 'no_round' });
    const idx = req.body.index;
    if (r.revealed[idx]) return reply.code(400).send({ error: 'already_revealed' });
    r.revealed[idx] = true;
    if (r.layout[idx] === 'm') {
      activeMines.delete(uid);
      await app.prisma.casinoBet.create({
        data: {
          userId: uid, game: 'mines', stake: r.bet, payout: 0,
          serverSeed: r.serverSeed, clientSeed: r.clientSeed, nonce: r.nonce,
          resultJson: JSON.stringify({ layout: r.layout, picks: r.picks, won: false })
        }
      });
      const u = await app.prisma.user.findUnique({ where: { id: uid } });
      return { hit: 'mine', layout: r.layout, serverSeed: r.serverSeed, balance: u.balance };
    }
    r.picks.push(idx);
    const mult = minesMult(r.mines, r.picks.length);
    const payout = Math.round(r.bet * mult);
    return { hit: 'gem', multiplier: mult, payout };
  });

  app.post('/mines/cashout', { preHandler: app.authRequired }, async (req, reply) => {
    const uid = req.user.id;
    const r = activeMines.get(uid);
    if (!r) return reply.code(400).send({ error: 'no_round' });
    if (!r.picks.length) return reply.code(400).send({ error: 'no_picks' });
    const mult = minesMult(r.mines, r.picks.length);
    const payout = Math.round(r.bet * mult);
    await credit(app, uid, payout);
    activeMines.delete(uid);
    await app.prisma.casinoBet.create({
      data: {
        userId: uid, game: 'mines', stake: r.bet, payout,
        serverSeed: r.serverSeed, clientSeed: r.clientSeed, nonce: r.nonce,
        resultJson: JSON.stringify({ layout: r.layout, picks: r.picks, mult, won: true })
      }
    });
    const u = await app.prisma.user.findUnique({ where: { id: uid } });
    return { won: true, multiplier: mult, payout, layout: r.layout, serverSeed: r.serverSeed, balance: u.balance };
  });
}
