import bcrypt from 'bcryptjs';

export function registerAuth(app) {
  // Декоратор який перевіряє JWT або повертає 401
  app.decorate('authRequired', async (req, reply) => {
    try {
      await req.jwtVerify();
      const u = await app.prisma.user.findUnique({ where: { id: req.user.id } });
      if (!u) return reply.code(401).send({ error: 'user_gone' });
      req.userRow = u;
    } catch (e) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  // Декоратор для admin/operator
  app.decorate('adminRequired', async (req, reply) => {
    try {
      await req.jwtVerify();
      const u = await app.prisma.user.findUnique({ where: { id: req.user.id } });
      if (!u || (u.role !== 'admin' && u.role !== 'operator')) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      req.userRow = u;
    } catch (e) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  // Утиліти
  app.decorate('hashPassword', (pwd) => bcrypt.hash(pwd, 12));
  app.decorate('verifyPassword', (pwd, hash) => bcrypt.compare(pwd, hash));

  app.decorate('issueToken', (user, reply) => {
    const token = app.jwt.sign({ id: user.id, username: user.username }, { expiresIn: '14d' });
    reply.setCookie('tb_token', token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 14 * 24 * 3600
    });
    return token;
  });

  app.decorate('clearToken', (reply) => {
    reply.clearCookie('tb_token', { path: '/' });
  });
}
