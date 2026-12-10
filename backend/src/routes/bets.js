// Купон ставок. Приймає picks[], валідує баланс, зберігає Bet + BetPick атомарно.
import { config } from '../config.js';

export default async function betsRoutes(app) {

  app.post('/', {
    preHandler: app.authRequired,
    schema: {
      body: {
        type: 'object',
        required: ['type', 'stake', 'picks'],
        properties: {
          type: { type: 'string', enum: ['single', 'express'] },
          stake: { type: 'number', minimum: config.limits.minBetUah / 100, maximum: config.limits.maxBetUah / 100 },
          picks: {
            type: 'array', minItems: 1, maxItems: 10,
            items: {
              type: 'object',
              required: ['matchId', 'league', 'home', 'away', 'selection', 'label', 'coef'],
              properties: {
                matchId:   { type: 'string', maxLength: 64 },
                league:    { type: 'string', maxLength: 120 },
                home:      { type: 'string', maxLength: 120 },
                away:      { type: 'string', maxLength: 120 },
                market:    { type: 'string', enum: ['h2h', 'totals', 'spreads'] },
                selection: { type: 'string', maxLength: 32 },
                point:     { type: ['number', 'null'] },
                label:     { type: 'string', maxLength: 120 },
                coef:      { type: 'number', minimum: 1.01, maximum: 1000 }
              }
            }
          }
        }
      }
    }
  }, async (req, reply) => {
    const uid = req.user.id;
    const { type, stake, picks } = req.body;
    const stakeCents = Math.round(stake * 100);

    if (type === 'express' && new Set(picks.map(p => p.matchId)).size !== picks.length) {
      return reply.code(400).send({ error: 'duplicate_match_in_express' });
    }

    try {
      const result = await app.prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: uid } });
        if (user.balance < stakeCents) {
          throw Object.assign(new Error('insufficient_balance'), { statusCode: 400 });
        }
        await tx.user.update({ where: { id: uid }, data: { balance: { decrement: stakeCents } } });

        if (type === 'express' || picks.length === 1) {
          const totalCoef = picks.reduce((a, p) => a * p.coef, 1);
          const potentialPayout = Math.round(stakeCents * totalCoef);
          const bet = await tx.bet.create({
            data: {
              userId: uid, type, stake: stakeCents, totalCoef, potentialPayout, status: 'wait',
              picks: {
                create: picks.map(p => ({
                  matchId: p.matchId, league: p.league,
                  homeTeam: p.home, awayTeam: p.away,
                  market: p.market || 'h2h',
                  selection: p.selection, point: p.point ?? null,
                  label: p.label, coef: p.coef
                }))
              }
            },
            include: { picks: true }
          });
          return [bet];
        } else {
          const perStake = Math.round(stakeCents / picks.length);
          const bets = [];
          for (const p of picks) {
            const bet = await tx.bet.create({
              data: {
                userId: uid, type: 'single', stake: perStake, totalCoef: p.coef,
                potentialPayout: Math.round(perStake * p.coef), status: 'wait',
                picks: { create: [{ matchId: p.matchId, league: p.league, homeTeam: p.home, awayTeam: p.away, market: p.market || 'h2h', selection: p.selection, point: p.point ?? null, label: p.label, coef: p.coef }] }
              },
              include: { picks: true }
            });
            bets.push(bet);
          }
          return bets;
        }
      });
      return { bets: result };
    } catch (e) {
      if (e.statusCode === 400) return reply.code(400).send({ error: e.message });
      throw e;
    }
  });

  app.get('/', {
    preHandler: app.authRequired,
    schema: {
      querystring: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['all', 'wait', 'win', 'lose'] },
          limit:  { type: 'integer', minimum: 1, maximum: 100 },
          offset: { type: 'integer', minimum: 0 }
        }
      }
    }
  }, async (req) => {
    const uid = req.user.id;
    const status = req.query.status || 'all';
    const limit = req.query.limit || 50;
    const offset = req.query.offset || 0;
    const where = { userId: uid };
    if (status !== 'all') where.status = status;
    const bets = await app.prisma.bet.findMany({
      where, orderBy: { createdAt: 'desc' },
      take: limit, skip: offset,
      include: { picks: true }
    });
    return { bets };
  });
}
