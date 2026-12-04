/* Будівельні блоки схем: поле = нормалізація + правило з domain/validation.ts.
   Відсутнє поле сприймається як порожній рядок, тож користувач бачить людський текст
   («Вкажи email…»), а не технічне «expected string, received undefined». */

import { z } from 'zod';
import { normalizeContact, normalizePhone, normalizeSpaces, rules } from '../domain/validation.js';

const text = z.preprocess((v) => (v === undefined || v === null ? '' : v), z.string({ error: 'Поле має бути текстом.' }));

function ruled(normalize: (v: string) => string, rule: (v: string) => string) {
  return text.transform(normalize).superRefine((value, ctx) => {
    const message = rule(value);
    if (message) ctx.addIssue({ code: 'custom', message });
  });
}

export const nameField = ruled(normalizeSpaces, rules.name);
export const emailField = ruled((v) => v.trim(), rules.email);
export const phoneField = ruled(normalizePhone, rules.phone);
export const messageField = ruled((v) => v.trim(), rules.message);
export const contactField = ruled(normalizeContact, rules.contact);

/** Згода на обробку даних: лише true */
export const consentField = (message: string) =>
  z.literal(true, { error: message });

export const ageField = z.coerce
  .number({ error: 'Вкажи вік числом.' })
  .int('Вкажи вік цілим числом.')
  .min(13, 'Курс для підлітків 13–17 років.')
  .max(17, 'Курс для підлітків 13–17 років.');

export const whoField = z.enum(['student', 'parent'], { error: 'Обери, хто заповнює: учень чи батьки.' });

/** Поле-пастка для ботів: людина його не бачить і лишає порожнім */
export const honeypotField = z.string({ error: 'Поле має бути текстом.' }).max(200, 'Задовге значення.').optional();
