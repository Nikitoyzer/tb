// Тикети саппорту: юзер створює/відповідає, оператор відповідає з адмінки.
export default async function supportRoutes(app) {

  // GET /api/support/tickets — список тикетів юзера
  app.get('/tickets', { preHandler: app.authRequired }, async (req) => {
    const list = await app.prisma.ticket.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: { messages: { orderBy: { createdAt: 'asc' } } }
    });
    return { tickets: list };
  });

  // POST /api/support/tickets — створити новий
  app.post('/tickets', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', properties: { subject: { type: 'string', maxLength: 120 } } } }
  }, async (req) => {
    const t = await app.prisma.ticket.create({
      data: { userId: req.user.id, subject: req.body?.subject || null, status: 'open' }
    });
    // Авто-вітання
    await app.prisma.message.create({
      data: { ticketId: t.id, author: 'bot', text: 'Вітаю! 👋 Я Олена з підтримки TheBet. Чим можу допомогти?' }
    });
    return { ticket: await getTicket(app, t.id) };
  });

  // POST /api/support/tickets/:id/messages — відправити повідомлення
  app.post('/tickets/:id/messages', {
    preHandler: app.authRequired,
    schema: {
      body: { type: 'object', required: ['text'], properties: { text: { type: 'string', minLength: 1, maxLength: 2000 } } }
    }
  }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const t = await app.prisma.ticket.findFirst({ where: { id, userId: req.user.id } });
    if (!t) return reply.code(404).send({ error: 'not_found' });
    if (t.status === 'closed') return reply.code(400).send({ error: 'ticket_closed' });

    await app.prisma.message.create({ data: { ticketId: id, author: 'user', text: req.body.text } });

    // Автовідповідь-бот поки оператор не підключився
    const botReply = autoReply(req.body.text);
    if (botReply) {
      await app.prisma.message.create({ data: { ticketId: id, author: 'bot', text: botReply } });
    }

    return { ticket: await getTicket(app, id) };
  });

  // POST /api/support/tickets/:id/close
  app.post('/tickets/:id/close', { preHandler: app.authRequired }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const t = await app.prisma.ticket.findFirst({ where: { id, userId: req.user.id } });
    if (!t) return reply.code(404).send({ error: 'not_found' });
    await app.prisma.ticket.update({ where: { id }, data: { status: 'closed', closedAt: new Date() } });
    return { ok: true };
  });
}

async function getTicket(app, id) {
  return app.prisma.ticket.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: 'asc' } } }
  });
}

function autoReply(text) {
  const s = text.toLowerCase();
  if (/картк|карт[иа]|visa|mastercard|card/.test(s))
    return 'Оплата карткою — через оператора. Надішліть, будь ласка:<br>1) Сума поповнення (₴)<br>2) Ваш логін<br>Оператор підтвердить і дасть реквізити. 3-5 хвилин.';
  if (/депозит|поповн|txid|не зарах/.test(s))
    return 'Якщо депозит у крипті не зарахований за 20 хв — надішліть TXID (hash транзакції) і мережу. Оператор перевірить і зарахує вручну.';
  if (/вивід|вывод|виплат/.test(s))
    return 'Виплати до 60 хв у крипті. Мін. 1000 ₴. Для картки — напишіть сума + реквізити, оператор оформить.';
  if (/бонус|промо|кешбек/.test(s))
    return 'Бонуси:<br>🎁 +100% до 10 000 ₴ на перший депозит (відіграш ×30)<br>💰 Кешбек 10% щопонеділка<br>🎲 Експрес +5% за подію';
  if (/правил|rules|умови/.test(s))
    return 'Основне: 18+, один акаунт на людину, відіграш бонусу ×30, мін. вивід 1000 ₴.';
  if (/привіт|здоров|hi|hello|добр/.test(s))
    return 'Вітаю! 👋 Чим допомогти — депозит, вивід, бонуси, проблема з грою?';
  if (/проблем|не прац|помилк|баг/.test(s))
    return 'Опишіть: 1) розділ/гра, 2) що сталось, 3) скріншот якщо можна. Оператор підключиться за 1-2 хв.';
  return 'Передам питання оператору — відповість за 1-2 хв.';
}
