import { PrismaClient } from '@prisma/client';
import { createApp, type AppOptions } from '../src/app.js';
import { seed } from '../prisma/seed.js';

export const prisma = new PrismaClient();

/** Чиста база з початковими даними перед кожним тестом */
export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE "Lead", "Registration", "Event", "PromoCode" RESTART IDENTITY CASCADE');
  await seed(prisma);
}

export const ALLOWED_ORIGIN = 'https://veronikameln-prog.github.io';

export function makeApp(options: Partial<AppOptions> = {}) {
  return createApp({ prisma, corsOrigins: [ALLOWED_ORIGIN], logging: false, writeLimit: 1000, ...options });
}
