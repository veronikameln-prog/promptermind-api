import { z } from 'zod';
import { EXTRA_KEYS, LIMITS, MODULE_KEYS } from '../domain/catalog.js';

const count = (limit: { min: number; max: number }, what: string) =>
  z.coerce
    .number({ error: `Введіть ${what} від ${limit.min} до ${limit.max}.` })
    .int(`Введіть ціле число від ${limit.min} до ${limit.max}.`)
    .min(limit.min, `Введіть ${what} від ${limit.min} до ${limit.max}.`)
    .max(limit.max, `Введіть ${what} від ${limit.min} до ${limit.max}.`);

/** Вхід калькулятора — те саме, що обирає користувач у планувальнику на сайті */
export const QuoteInput = z.object({
  modules: z
    .array(z.enum(MODULE_KEYS as [string, ...string[]], { error: 'Невідомий модуль.' }), { error: 'Обери хоча б один модуль.' })
    .min(1, 'Обери хоча б один модуль.')
    .max(MODULE_KEYS.length),
  lessonsPerWeek: count(LIMITS.lessonsPerWeek, 'кількість уроків'),
  students: count(LIMITS.students, 'кількість учнів'),
  extras: z.array(z.enum(EXTRA_KEYS as [string, ...string[]], { error: 'Невідома опція.' })).max(EXTRA_KEYS.length).default([]),
  promoCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(20, 'Промокод задовгий.')
    .optional()
    .transform((v) => v || undefined)
});

export type QuoteInput = z.infer<typeof QuoteInput>;
