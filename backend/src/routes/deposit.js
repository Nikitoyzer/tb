// Депозит: створює платіж у NOWPayments → клієнт отримує адресу → NOWPayments webhook зараховує баланс.
import crypto from 'node:crypto';
import { config } from '../config.js';
import { nowpayments } from '../lib/nowpayments.js';

export default async function depositRoutes(app) {

  // GET /api/deposit/options — список крипто
  app.get('/options', async () => {
    return {
      cryptos: Object.entries(config.cryptos).map(([id, c]) => ({
        id, name: c.name, net: c.net, rate: c.rate
      })),
      minUah: config.limits.minDepositUah / 100
    };
  });

  // POST /api/deposit/create — створити інвойс
  app.post('/create', {
    preHandler: app.authRequired,
    schema: { body: { type: 'object', required: ['cryptoKind', 'amount'], properties: {
      cryptoKind: { type: 'string', enum: Object.keys(config.cryptos) },
      amount:     { type: 'number', minimum: config.limits.minDepositUah / 100 }
    } } }
  }, async (req, reply) => {
    const uid = req.user.id;
    const { cryptoKind, amount } = req.body;
    const c = config.cryptos[cryptoKind];
    const uahCents = Math.round(amount * 100);
    const orderId = `tb_${uid}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    try {
      const np = await nowpayments.createPayment({
        price_amount: amount,
        price_currency: 'uah',
        pay_currency: c.npCode,
        order_id: orderId,
        order_description: `TheBet deposit user ${uid}`,
        ipn_callback_url: `${config.publicUrl}/api/webhook/nowpayments`
      });
      const d = await app.prisma.deposit.create({
        data: {
          userId: uid, method: 'crypto', cryptoKind,
          uahAmount: uahCents,
          cryptoAmount: String(np.pay_amount),
          npPaymentId: String(np.payment_id),
          npOrderId: orderId,
          status: 'pending'
        }
      });
      return {
        depositId: d.id,
        address: np.pay_address,
        amount: np.pay_amount,
        currency: c.name,
        net: c.net,
        rate: c.rate,
        expires: np.expiration_estimate_date,
        status: 'pending'
      };
    } catch (e) {
      req.log.error({ err: e, body: e.body }, 'nowpayments createPayment failed');
      return reply.code(502).send({ error: 'payment_provider_error', message: e.message });
    }
  });

  // GET /api/deposit/:id/status — перевірити статус
  app.get('/:id/status', { preHandler: app.authRequired }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const d = await app.prisma.deposit.findFirst({ where: { id, userId: req.user.id } });
    if (!d) return reply.code(404).send({ error: 'not_found' });
    // Якщо все ще pending — підтягнути свіжий стан
    if (d.status === 'pending' || d.status === 'confirming') {
      try {
        if (d.npPaymentId) {
          const np = await nowpayments.getPayment(d.npPaymentId);
          const mapped = mapStatus(np.payment_status);
          if (mapped !== d.status) {
            await app.prisma.deposit.update({ where: { id: d.id }, data: { status: mapped } });
            d.status = mapped;
          }
        }
      } catch {}
    }
    return d;
  });

  // GET /api/deposit — список депозитів юзера
  app.get('/', { preHandler: app.authRequired }, async (req) => {
    const list = await app.prisma.deposit.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 20
    });
    return { deposits: list };
  });
}

function mapStatus(np) {
  switch (np) {
    case 'finished':
    case 'confirmed': return 'finished';
    case 'confirming':
    case 'sending':   return 'confirming';
    case 'failed':
    case 'refunded':
    case 'expired':   return 'failed';
    default:          return 'pending';
  }
}

export { mapStatus };
