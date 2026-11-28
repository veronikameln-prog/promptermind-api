/* Початкові дані: промокоди (ті самі, що були в коді сайту) та інтенсив 21.03.2027.
   Запуск: npm run db:seed. Повторний запуск безпечний (upsert). */

import { PrismaClient, PromoType } from '@prisma/client';

const prisma = new PrismaClient();

const promoCodes = [
  { code: 'START10', type: PromoType.PERCENT, value: 10, description: '−10 % на навчання' },
  { code: 'FRIEND15', type: PromoType.PERCENT, value: 15, description: '−15 % за запрошенням друга' },
  { code: 'DUO20', type: PromoType.PERCENT, value: 20, minModules: 2, description: '−20 % при виборі від 2 модулів' },
  { code: 'MINUS500', type: PromoType.FIXED, value: 500, minSubtotal: 2000, description: '−500 ₴ при замовленні від 2 000 ₴' }
];

export async function seed(client: PrismaClient = prisma) {
  for (const promo of promoCodes) {
    await client.promoCode.upsert({ where: { code: promo.code }, update: promo, create: promo });
  }

  const intensive = {
    slug: 'intensive-2027',
    title: 'ШІ-інтенсив PrompterMind',
    city: 'Львів',
    address: 'вул. Степана Бандери, 12',
    startsAt: new Date('2027-03-21T10:00:00+02:00'),
    endsAt: new Date('2027-03-21T17:00:00+02:00'),
    capacity: 30
  };
  await client.event.upsert({ where: { slug: intensive.slug }, update: intensive, create: intensive });
}

// Запуск як скрипта (npm run db:seed), а не імпорт із тестів
if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed.ts')) {
  seed()
    .then(() => console.log('Seed: промокоди й інтенсив додано'))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
