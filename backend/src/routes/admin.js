// Адмінка оператора: список юзерів, тикетів, депозитів, виводів.
// Ручне зарахування карткових депозитів, обробка виводів.
export default async function adminRoutes(app) {

  // --- STATS ---
  app.get('/stats', { preHandler: app.adminRequired }, async () => {
    const [users, bets, deposits, withdraws, openTickets] = await Promise.all([
      app.prisma.user.count(),
      app.prisma.bet.count(),
      app.prisma.deposit.aggregate({ _sum: { uahAmount: true }, where: { status: 'finished' } }),
      app.prisma.withdraw.aggregate({ _sum: { uahAmount: true }, where: { status: 'sent' } }),
      app.prisma.ticket.count({ where: { status: 'open' } })
    ]);
    return {
      users, bets,
      depositsSum: deposits._sum.uahAmount || 0,
      withdrawsSum: withdraws._sum.uahAmount || 0,
      openTickets
    };
  });

  // --- USERS ---
  app.get('/users', { preHandler: app.adminRequired }, async (req) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const where = q ? { OR: [{ email: { contains: q } }, { username: { contains: q } }] } : {};
    const users = await app.prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, email: true, username: true, balance: true, role: true, createdAt: true }
    });
    return { users };
  });

  app.post('/users/:id/adjust', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', required: ['amount', 'reason'], properties: {
      amount: { type: 'number' }, reason: { type: 'string', minLength: 3, maxLength: 200 }
    } } }
  }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const cents = Math.round(req.body.amount * 100);
    const u = await app.prisma.user.update({ where: { id }, data: { balance: { increment: cents } } });
    req.log.info({ operator: req.user.id, user: id, amount: cents, reason: req.body.reason }, 'balance_adjust');
    return { balance: u.balance };
  });

  // --- DEPOSITS (список, ручне зарахування карткових) ---
  app.get('/deposits', { preHandler: app.adminRequired }, async (req) => {
    const status = req.query.status || 'all';
    const where = status === 'all' ? {} : { status };
    const list = await app.prisma.deposit.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 100,
      include: { user: { select: { id: true, username: true, email: true } } }
    });
    return { deposits: list };
  });

  app.post('/deposits/:id/confirm', { preHandler: app.adminRequired }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const d = await app.prisma.deposit.findUnique({ where: { id } });
    if (!d) return reply.code(404).send({ error: 'not_found' });
    if (d.status === 'finished') return reply.code(400).send({ error: 'already_finished' });
    await app.prisma.$transaction([
      app.prisma.deposit.update({ where: { id }, data: { status: 'finished', confirmedAt: new Date(), operatorId: req.user.id } }),
      app.prisma.user.update({ where: { id: d.userId }, data: { balance: { increment: d.uahAmount } } })
    ]);
    return { ok: true };
  });

  // Створення ручного депозиту (картка): оператор заповнює
  app.post('/deposits/card', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', required: ['userId', 'amount', 'note'], properties: {
      userId: { type: 'integer' }, amount: { type: 'number', minimum: 1 }, note: { type: 'string', maxLength: 200 }
    } } }
  }, async (req) => {
    const { userId, amount, note } = req.body;
    const cents = Math.round(amount * 100);
    const [d] = await app.prisma.$transaction([
      app.prisma.deposit.create({
        data: { userId, method: 'card', uahAmount: cents, status: 'finished', confirmedAt: new Date(), operatorId: req.user.id, note }
      }),
      app.prisma.user.update({ where: { id: userId }, data: { balance: { increment: cents } } })
    ]);
    return { deposit: d };
  });

  // --- WITHDRAWS ---
  app.get('/withdraws', { preHandler: app.adminRequired }, async (req) => {
    const status = req.query.status || 'all';
    const where = status === 'all' ? {} : { status };
    const list = await app.prisma.withdraw.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 100,
      include: { user: { select: { id: true, username: true, email: true } } }
    });
    return { withdraws: list };
  });

  app.post('/withdraws/:id/sent', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', required: ['txid'], properties: { txid: { type: 'string', minLength: 10, maxLength: 128 } } } }
  }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const w = await app.prisma.withdraw.findUnique({ where: { id } });
    if (!w) return reply.code(404).send({ error: 'not_found' });
    if (w.status !== 'pending' && w.status !== 'processing') return reply.code(400).send({ error: 'wrong_state' });
    await app.prisma.withdraw.update({
      where: { id },
      data: { status: 'sent', txid: req.body.txid, processedAt: new Date(), operatorId: req.user.id }
    });
    return { ok: true };
  });

  app.post('/withdraws/:id/reject', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', properties: { reason: { type: 'string', maxLength: 200 } } } }
  }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const w = await app.prisma.withdraw.findUnique({ where: { id } });
    if (!w) return reply.code(404).send({ error: 'not_found' });
    if (w.status === 'sent') return reply.code(400).send({ error: 'already_sent' });
    // повертаємо гроші
    await app.prisma.$transaction([
      app.prisma.withdraw.update({
        where: { id },
        data: { status: 'rejected', processedAt: new Date(), operatorId: req.user.id, note: req.body.reason }
      }),
      app.prisma.user.update({ where: { id: w.userId }, data: { balance: { increment: w.uahAmount } } })
    ]);
    return { ok: true };
  });

  // --- TICKETS ---
  app.get('/tickets', { preHandler: app.adminRequired }, async (req) => {
    const status = req.query.status || 'all';
    const where = status === 'all' ? {} : { status };
    const list = await app.prisma.ticket.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 100,
      include: {
        user: { select: { id: true, username: true, email: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 }
      }
    });
    return { tickets: list };
  });

  app.get('/tickets/:id', { preHandler: app.adminRequired }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const t = await app.prisma.ticket.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, email: true, balance: true } },
        messages: { orderBy: { createdAt: 'asc' } }
      }
    });
    if (!t) return reply.code(404).send({ error: 'not_found' });
    return { ticket: t };
  });

  app.post('/tickets/:id/reply', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', required: ['text'], properties: { text: { type: 'string', minLength: 1, maxLength: 2000 } } } }
  }, async (req) => {
    const id = parseInt(req.params.id, 10);
    const m = await app.prisma.message.create({
      data: { ticketId: id, author: 'operator', operatorId: req.user.id, text: req.body.text }
    });
    return { message: m };
  });

  app.post('/tickets/:id/close', { preHandler: app.adminRequired }, async (req) => {
    const id = parseInt(req.params.id, 10);
    await app.prisma.ticket.update({ where: { id }, data: { status: 'closed', closedAt: new Date() } });
    return { ok: true };
  });

  // --- Промовання до operator ---
  app.post('/users/:id/role', {
    preHandler: app.adminRequired,
    schema: { body: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['user', 'operator', 'admin'] } } } }
  }, async (req, reply) => {
    if (req.userRow.role !== 'admin') return reply.code(403).send({ error: 'admin_only' });
    const id = parseInt(req.params.id, 10);
    const u = await app.prisma.user.update({ where: { id }, data: { role: req.body.role } });
    return { role: u.role };
  });
}
