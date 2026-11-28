/* Дві форми сайту → одна точка POST /api/leads, тип визначає поле "type":
   - "question" — форма «Залиш заявку» в розділі «Контакти»;
   - "trial"    — вікно «Запис на пробний урок» (може містити план із калькулятора). */

import { z } from 'zod';
import { QuoteInput } from './quote.js';
import { ageField, consentField, contactField, emailField, honeypotField, messageField, nameField, phoneField, whoField } from './fields.js';

const QuestionLead = z.object({
  type: z.literal('question'),
  name: nameField,
  email: emailField,
  phone: phoneField,
  topic: z.enum(['trial', 'module', 'price', 'other'], { error: 'Обери тему звернення.' }),
  message: messageField,
  agreement: consentField('Без згоди на обробку даних ми не зможемо відповісти.'),
  website: honeypotField
});

const TrialLead = z.object({
  type: z.literal('trial'),
  name: nameField,
  who: whoField,
  age: ageField,
  contact: contactField,
  module: z.enum(['start', 'bots', 'prompting', 'unknown'], { error: 'Обери модуль або «Ще не знаю».' }).default('unknown'),
  consent: consentField('Потрібна згода на обробку контактних даних.'),
  plan: QuoteInput.optional(),
  website: honeypotField
});

export const LeadInput = z.discriminatedUnion('type', [QuestionLead, TrialLead], {
  error: 'Поле type має бути "question" або "trial".'
});

export type LeadInput = z.infer<typeof LeadInput>;
