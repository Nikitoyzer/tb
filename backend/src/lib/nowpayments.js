// Клієнт NOWPayments. Non-custodial режим: створюємо платіж, кошти йдуть прямо на payout wallet.
import crypto from 'node:crypto';
import { config } from '../config.js';

export class NowPaymentsError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

async function call(path, method = 'GET', body = null) {
  if (!config.nowpayments.apiKey) throw new NowPaymentsError('NOWPAYMENTS_API_KEY not set', 500);
  const r = await fetch(config.nowpayments.baseUrl + path, {
    method,
    headers: { 'x-api-key': config.nowpayments.apiKey, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const txt = await r.text();
  let json; try { json = JSON.parse(txt); } catch { json = { raw: txt }; }
  if (!r.ok) throw new NowPaymentsError(json?.message || 'nowpayments_error', r.status, json);
  return json;
}

export const nowpayments = {
  status()     { return call('/status'); },
  currencies() { return call('/currencies'); },

  estimate({ amount, currency_from = 'uah', currency_to }) {
    const q = new URLSearchParams({ amount: String(amount), currency_from, currency_to });
    return call('/estimate?' + q.toString());
  },

  createPayment({ price_amount, price_currency = 'uah', pay_currency, order_id, order_description, ipn_callback_url }) {
    return call('/payment', 'POST', {
      price_amount, price_currency, pay_currency, order_id, order_description, ipn_callback_url
    });
  },

  getPayment(id) { return call(`/payment/${id}`); },

  // HMAC-SHA512 верифікація NOWPayments IPN
  verifyIPN(payload, signature) {
    if (!config.nowpayments.ipnSecret) return false;
    if (!signature) return false;
    const sorted = sortedJson(payload);
    const hmac = crypto.createHmac('sha512', config.nowpayments.ipnSecret).update(sorted).digest('hex');
    try { return crypto.timingSafeEqual(Buffer.from(hmac, 'hex'), Buffer.from(signature, 'hex')); }
    catch { return false; }
  }
};

// Канонічний JSON з сортованими ключами — для IPN verify
function sortedJson(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(sortedJson).join(',') + ']';
  if (obj && typeof obj === 'object') {
    const keys = Object.keys(obj).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + sortedJson(obj[k])).join(',') + '}';
  }
  return JSON.stringify(obj);
}
