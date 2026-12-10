// GET /api/user/stats — агреговані дані для «Мої ставки»
export default async function userRoutes(app) {
  app.get('/stats', { preHandler: app.authRequired }, async (req) => {
    const uid = req.user.id;
    const [inplay, totalCnt, wonCnt, wonSum, lostSum] = await Promise.all([
      app.prisma.bet.aggregate({ _sum: { stake: true }, where: { userId: uid, status: 'wait' } }),
      app.prisma.bet.count({ where: { userId: uid } }),
      app.prisma.bet.count({ where: { userId: uid, status: 'win' } }),
      app.prisma.bet.aggregate({ _sum: { potentialPayout: true }, where: { userId: uid, status: 'win' } }),
      app.prisma.bet.aggregate({ _sum: { stake: true }, where: { userId: uid, status: 'lose' } })
    ]);
    const balance = req.userRow.balance;
    const profit = (wonSum._sum.potentialPayout || 0)
      - (wonCnt ? await getWonStakes(app, uid) : 0)
      - (lostSum._sum.stake || 0);
    return {
      balance,
      inplayStake: inplay._sum.stake || 0,
      totalBets: totalCnt,
      wonBets: wonCnt,
      profit
    };
  });
}

async function getWonStakes(app, uid) {
  const r = await app.prisma.bet.aggregate({ _sum: { stake: true }, where: { userId: uid, status: 'win' } });
  return r._sum.stake || 0;
}
