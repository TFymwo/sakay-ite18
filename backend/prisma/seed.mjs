import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();
try {
  const labels = ['HONDA CLICK 125', 'HONDA BEAT', 'YAMAHA MIO I 125'];
  await db.$transaction(labels.map(label => db.motorcycleModel.upsert({
    where: { label }, update: {}, create: { label }
  })));
  console.log('Seeded motorcycle model catalog.');
} finally {
  await db.$disconnect();
}
