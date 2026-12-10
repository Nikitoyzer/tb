// Виводи: створюється заявка, оператор обробляє через адмінку.
import { config } from '../config.js';

export default async function withdrawRoutes(app) {

  app.post('/', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['cryptoKind', 'amount', 'address'], properties: {
      cryptoKind: { type: 'string', enum: Object.keys(config.cryptos) },
      amount:     { type: 'number', minimum: config.limits.minWithdrawUah / 100 },
      address:    { type: 'string', minLength: 10, maxLength: 128 }
    } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    const { cryptoKind, amount, address } = req.body;
    const c = config.cryptos[cryptoKind];
    const uahCents = Math.round(amount * 100);

    try {
      const w = await app.prisma.$transaction(async (tx) => {
        const u = await tx.user.findUnique({ where: { id: uid } });
        if (u.balance < uahCents) throw Object.assign(new Error('insufficient_balance'), { statusCode: 400 });
        await tx.user.update({ where: { id: uid }, data: { balance: { decrement: uahCents } } });
        const cryptoAmount = (uahCents / c.rate).toFixed(8);
        return tx.withdraw.create({
          data: { userId: uid, cryptoKind, uahAmount: uahCents, cryptoAmount, address, status: 'pending' }
        });
      });
      return { withdraw: w };
    } catch (e) {
      if (e.statusCode === 400) return reply.code(400).send({ error: e.message });
      throw e;
    }
  });

  app.get('/', { preHandler: app.authRequired }, async (req) => {
    const list = await app.prisma.withdraw.findMany({
      where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 20
    });
    return { withdraws: list };
  });
}
