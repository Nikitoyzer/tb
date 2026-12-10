// POST /api/auth/register  — створення акаунту
// POST /api/auth/login     — вхід
// POST /api/auth/logout    — вихід
// GET  /api/auth/me        — поточний юзер
export default async function authRoutes(app) {

  app.post('/register', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['email', 'username', 'password'],
        properties: {
          email:    { type: 'string', format: 'email', maxLength: 120 },
          username: { type: 'string', minLength: 3, maxLength: 24, pattern: '^[a-zA-Z0-9_.-]+$' },
          password: { type: 'string', minLength: 6, maxLength: 128 },
          promo:    { type: 'string', maxLength: 32 }
        }
      }
    }
  }, async (req, reply) => {
    const { email, username, password } = req.body;
    const emailLow = email.toLowerCase();
    const existing = await app.prisma.user.findFirst({
      where: { OR: [{ email: emailLow }, { username }] }
    });
    if (existing) return reply.code(409).send({ error: 'exists' });
    const passwordHash = await app.hashPassword(password);
    const user = await app.prisma.user.create({
      data: { email: emailLow, username, passwordHash, balance: 0, bonusEligible: true }
    });
    app.issueToken(user, reply);
    return { id: user.id, username: user.username, balance: user.balance };
  });

  app.post('/login', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['id', 'password'],
        properties: {
          id: { type: 'string', maxLength: 120 },
          password: { type: 'string', maxLength: 128 }
        }
      }
    }
  }, async (req, reply) => {
    const { id, password } = req.body;
    const idLow = id.toLowerCase();
    const user = await app.prisma.user.findFirst({
      where: { OR: [{ email: idLow }, { username: id }] }
    });
    if (!user) return reply.code(401).send({ error: 'bad_credentials' });
    const ok = await app.verifyPassword(password, user.passwordHash);
    if (!ok) return reply.code(401).send({ error: 'bad_credentials' });
    app.issueToken(user, reply);
    return { id: user.id, username: user.username, balance: user.balance, role: user.role };
  });

  app.post('/logout', async (req, reply) => {
    app.clearToken(reply);
    return { ok: true };
  });

  app.get('/me', { preHandler: app.authRequired }, async (req) => {
    const u = req.userRow;
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      balance: u.balance,
      bonusEligible: u.bonusEligible,
      role: u.role,
      createdAt: u.createdAt
    };
  });
}
