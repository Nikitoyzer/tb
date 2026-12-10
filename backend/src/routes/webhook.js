// Webhook від NOWPayments. ВАЖЛИВО: верифікуємо HMAC-підпис.
// Коли платіж "finished" — списуємо з Deposit → додаємо до баланса (атомарно).
import { nowpayments } from '../lib/nowpayments.js';
import { mapStatus } from './deposit.js';

export default async function webhookRoutes(app) {

  app.post('/nowpayments', async (req, reply) => {
    const signature = req.headers['x-nowpayments-sig'];
    const payload = req.body;

    if (!nowpayments.verifyIPN(payload, signature)) {
      req.log.warn({ payload, signature }, 'nowpayments IPN signature invalid');
      return reply.code(401).send({ error: 'bad_signature' });
    }

    const { payment_id, order_id, payment_status, actually_paid, pay_amount } = payload;
    req.log.info({ payment_id, order_id, payment_status }, 'nowpayments IPN');

    const d = await app.prisma.deposit.findFirst({
      where: { OR: [{ npPaymentId: String(payment_id) }, { npOrderId: order_id }] }
    });
    if (!d) {
      req.log.warn({ payment_id, order_id }, 'deposit not found');
      return reply.code(404).send({ error: 'deposit_not_found' });
    }

    const newStatus = mapStatus(payment_status);

    // Атомарно: ставимо статус + зараховуємо баланс якщо вперше finished
    if (newStatus === 'finished' && d.status !== 'finished') {
      await app.prisma.$transaction([
        app.prisma.deposit.update({ where: { id: d.id }, data: { status: 'finished', confirmedAt: new Date() } }),
        app.prisma.user.update({ where: { id: d.userId }, data: { balance: { increment: d.uahAmount } } })
      ]);
      req.log.info({ depositId: d.id, userId: d.userId, amount: d.uahAmount }, 'deposit credited');
    } else if (newStatus !== d.status) {
      await app.prisma.deposit.update({ where: { id: d.id }, data: { status: newStatus } });
    }

    return { ok: true };
  });
}
