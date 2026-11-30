/* Знеособлення даних для демо-входу в адмінку.
   Відвідувач портфоліо бачить, як працює адмінка (списки, фільтри, лічильники), але не бачить
   справжніх контактів людей, які залишили заявки: імена, email, телефони, Telegram і текст
   повідомлень замасковано. Тип, статус, вік, модуль, розрахунок і дати лишаються — вони
   самі по собі людину не ідентифікують. */

import type { leadDto } from './admin.js';

type LeadDto = ReturnType<typeof leadDto>;

const DOTS = '•••';

/** «Ірина» → «І•••» */
export function maskName(name: string | null): string | null {
  if (name === null) return null;
  const first = Array.from(name.trim())[0];
  return first ? first + DOTS : DOTS;
}

/** «+380501234567» → «+380 •• ••• •• 67» (лишаємо код країни й дві останні цифри) */
export function maskPhone(phone: string | null): string | null {
  if (phone === null) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return DOTS;
  const country = phone.trim().startsWith('+380') ? '+380 ' : '';
  return `${country}•• ••• •• ${digits.slice(-2)}`;
}

/** «iryna@example.com» → «i•••@e•••.com» */
export function maskEmail(email: string | null): string | null {
  if (email === null) return null;
  const at = email.lastIndexOf('@');
  if (at < 1) return DOTS;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local[0]}${DOTS}@${host[0] ?? ''}${DOTS}${tld}`;
}

/** Telegram (@nick) або телефон */
export function maskContact(contact: string | null): string | null {
  if (contact === null) return null;
  const value = contact.trim();
  if (value.startsWith('@')) return '@' + (value[1] ?? '') + DOTS;
  if (/\d{4,}/.test(value.replace(/\D/g, ''))) return maskPhone(value);
  return maskName(value);
}

export const HIDDEN_MESSAGE = 'Текст приховано в демо-режимі';

export function maskLead(lead: LeadDto): LeadDto {
  return {
    ...lead,
    name: maskName(lead.name) ?? DOTS,
    email: maskEmail(lead.email),
    phone: maskPhone(lead.phone),
    contact: maskContact(lead.contact),
    message: lead.message === null ? null : HIDDEN_MESSAGE
  };
}

export function maskRegistration<T extends { name: string; contact: string }>(registration: T): T {
  return {
    ...registration,
    name: maskName(registration.name) ?? DOTS,
    contact: maskContact(registration.contact) ?? DOTS
  };
}
