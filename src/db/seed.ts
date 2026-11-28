/* Початкові дані: промокоди (ті самі, що були в коді сайту) та інтенсив 21.03.2027.
   Запуск: npm run db:seed (розробка) або node dist/db/seed.js (сервер, під час старту).
   Повторний запуск безпечний: створює лише те, чого ще немає. */

import { pathToFileURL } from 'node:url';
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
    // update: {} — лише створює відсутнє, тож ручні зміни в базі (вимкнений код) не перезаписуються при старті
    await client.promoCode.upsert({ where: { code: promo.code }, update: {}, create: promo });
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
  await client.event.upsert({ where: { slug: intensive.slug }, update: {}, create: intensive });
}

// Запуск як скрипта, а не імпорт із тестів
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seed()
    .then(() => console.log('Seed: промокоди й інтенсив додано'))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
