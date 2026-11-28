/* Розрахунок ціни на сервері: схема вже перевірила вхід, тут — пошук промокоду в базі й чиста арифметика. */

import type { PrismaClient } from '@prisma/client';
import { calculatePlan, type Plan } from '../domain/pricing.js';
import type { ExtraKey, ModuleKey } from '../domain/catalog.js';
import type { QuoteInput } from '../schemas/quote.js';

export async function quote(prisma: PrismaClient, input: QuoteInput, now: Date): Promise<Plan> {
  const planInput = {
    modules: input.modules as ModuleKey[],
    extras: input.extras as ExtraKey[],
    lessonsPerWeek: input.lessonsPerWeek,
    students: input.students
  };

  if (!input.promoCode) return calculatePlan(planInput, null);

  const promo = await prisma.promoCode.findUnique({ where: { code: input.promoCode } });
  const usable = promo && promo.active && (!promo.validUntil || promo.validUntil > now);

  if (!usable) {
    // Невідомий чи прострочений код — не помилка запиту: сума рахується без нього, а причина йде у відповідь
    const plan = calculatePlan(planInput, null);
    return {
      ...plan,
      promo: { code: input.promoCode, applied: false, amount: 0, reason: 'Такого промокоду немає або він уже не діє.', description: '' }
    };
  }

  return calculatePlan(planInput, promo);
}
