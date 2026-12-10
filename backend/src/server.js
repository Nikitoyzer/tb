import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config, assertProd } from './config.js';
import { prisma } from './plugins/db.js';
import { registerAuth } from './plugins/auth.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';
import sportsRoutes from './routes/sports.js';
import betsRoutes from './routes/bets.js';
import casinoRoutes from './routes/casino.js';
import depositRoutes from './routes/deposit.js';
import withdrawRoutes from './routes/withdraw.js';
import supportRoutes from './routes/support.js';
import adminRoutes from './routes/admin.js';
import webhookRoutes from './routes/webhook.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

assertProd();

const app = Fastify({
  logger: { level: config.env === 'production' ? 'info' : 'debug', transport: config.env === 'production' ? undefined : { target: 'pino-pretty' } },
  trustProxy: true,
  bodyLimit: 1024 * 1024
});

// CORS: у dev приймаємо всі, у проді — whitelist з ALLOWED_ORIGINS
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
await app.register(cors, {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);                        // Postman, server-side
    if (config.env !== 'production') return cb(null, true);    // dev — всі
    if (!allowedOrigins.length) return cb(null, true);         // whitelist порожній → дозволяємо
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error(`CORS: ${origin} не в whitelist`), false);
  },
  credentials: true
});

await app.register(cookie, { secret: config.cookieSecret });
await app.register(jwt, { secret: config.jwtSecret, cookie: { cookieName: 'tb_token', signed: false } });
await app.register(rateLimit, {
  max: 200,
  timeWindow: '1 minute',
  cache: 10000,
  keyGenerator: (req) => req.ip
});

// Робить prisma доступним через req.server.prisma
app.decorate('prisma', prisma);
registerAuth(app);

// --- API ---
app.register(async (api) => {
  api.get('/health', async () => ({ ok: true, time: new Date().toISOString() }));

  api.register(authRoutes,     { prefix: '/auth' });
  api.register(userRoutes,     { prefix: '/user' });
  api.register(sportsRoutes,   { prefix: '/sports' });
  api.register(betsRoutes,     { prefix: '/bets' });
  api.register(casinoRoutes,   { prefix: '/casino' });
  api.register(depositRoutes,  { prefix: '/deposit' });
  api.register(withdrawRoutes, { prefix: '/withdraw' });
  api.register(supportRoutes,  { prefix: '/support' });
  api.register(adminRoutes,    { prefix: '/admin' });
  api.register(webhookRoutes,  { prefix: '/webhook' });
}, { prefix: '/api' });

// --- Static (frontend) ---
await app.register(fastifyStatic, {
  root: path.resolve(__dirname, '../public'),
  prefix: '/',
  wildcard: false
});

// SPA fallback — все не-/api повертає index.html
app.setNotFoundHandler((req, reply) => {
  if (req.url.startsWith('/api')) return reply.code(404).send({ error: 'not_found' });
  return reply.sendFile('index.html');
});

app.setErrorHandler((err, req, reply) => {
  req.log.error({ err }, 'request error');
  if (err.validation) return reply.code(400).send({ error: 'validation', details: err.validation });
  if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message });
  reply.code(500).send({ error: 'internal' });
});

try {
  await app.listen({ host: '0.0.0.0', port: config.port });
  app.log.info(`TheBet running at ${config.publicUrl}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
