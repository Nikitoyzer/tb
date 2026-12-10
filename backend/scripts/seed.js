// Seed script: робить першого юзера з ADMIN_EMAIL адміном.
// Запуск: npm run seed  (після того як створив акаунт у фронті)
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const email = process.env.ADMIN_EMAIL;

if (!email) { console.error('ADMIN_EMAIL not set in .env'); process.exit(1); }

const u = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
if (!u) { console.error('User with that email not found. Register first in the app.'); process.exit(1); }

await prisma.user.update({ where: { id: u.id }, data: { role: 'admin' } });
console.log(`✓ ${u.username} (${u.email}) → admin`);
await prisma.$disconnect();
