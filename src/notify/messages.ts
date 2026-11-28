/* Тексти сповіщень у Telegram (HTML-розмітка). Усе, що ввів користувач, екранується —
   інакше ім'я на кшталт «<b>…» зламало б розмітку або підробило б вигляд повідомлення. */

import type { Lead, Registration } from '@prisma/client';
import type { Plan } from '../domain/pricing.js';

export const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TOPIC: Record<string, string> = { TRIAL: 'Пробний урок', MODULE: 'Вибір модуля', PRICE: 'Вартість і промокоди', OTHER: 'Інше' };
const WHO: Record<string, string> = { STUDENT: 'учень / учениця', PARENT: 'батьки' };
const MODULE: Record<string, string> = { start: 'Старт у ШІ', bots: 'Створення ботів', prompting: 'Просунутий промптинг', unknown: 'ще не знає' };

const uah = (n: number) => new Intl.NumberFormat('uk-UA').format(n).replace(/ /g, ' ') + ' ₴';
const line = (label: string, value: string | number | null | undefined) =>
  value === null || value === undefined || value === '' ? null : `<b>${label}:</b> ${escapeHtml(String(value))}`;
const join = (lines: (string | null)[]) => lines.filter(Boolean).join('\n');

/** Telegram-нікнейм робимо посиланням, телефон Telegram підсвітить сам */
function contactLine(contact: string | null) {
  if (!contact) return null;
  if (contact.startsWith('@')) return `<b>Контакт:</b> <a href="https://t.me/${escapeHtml(contact.slice(1))}">${escapeHtml(contact)}</a>`;
  return line('Контакт', contact);
}

function planLines(plan: Plan | null) {
  if (!plan) return [];
  const promo = plan.promo
    ? plan.promo.applied
      ? `${plan.promo.code} (−${uah(plan.promo.amount)})`
      : `${plan.promo.code} — не застосовано`
    : null;
  return [
    '',
    '<b>План із калькулятора</b>',
    line('Модулі', plan.modules.map((m) => m.title).join(', ')),
    line('Темп', `${plan.lessonsPerWeek} ур./тиж., ${plan.weeks} тиж.`),
    line('Учнів', plan.students),
    line('Опції', plan.extras.map((x) => x.title).join(', ')),
    line('Промокод', promo),
    line('До сплати', uah(plan.total))
  ];
}

export function leadMessage(lead: Lead, plan: Plan | null): string {
  if (lead.type === 'QUESTION') {
    return join([
      `📩 <b>Нове питання</b> · #${lead.id}`,
      line("Ім'я", lead.name),
      line('Тема', lead.topic ? TOPIC[lead.topic] : null),
      line('Email', lead.email),
      line('Телефон', lead.phone),
      '',
      lead.message ? `<blockquote>${escapeHtml(lead.message)}</blockquote>` : null
    ]);
  }

  return join([
    `🚀 <b>Запис на пробний урок</b> · #${lead.id}`,
    line("Ім'я", lead.name),
    line('Хто заповнив', lead.who ? WHO[lead.who] : null),
    line('Вік', lead.age),
    contactLine(lead.contact),
    line('Модуль', lead.module ? MODULE[lead.module] ?? lead.module : null),
    ...planLines(plan)
  ]);
}

export function registrationMessage(registration: Registration, event: { title: string; capacity: number }, seatsLeft: number): string {
  return join([
    `🎟 <b>Реєстрація на ${escapeHtml(event.title)}</b> · #${registration.id}`,
    line("Ім'я учасника", registration.name),
    line('Вік', registration.age),
    line('Хто заповнив', WHO[registration.who]),
    contactLine(registration.contact),
    '',
    `Зайнято ${event.capacity - seatsLeft} з ${event.capacity} місць` + (seatsLeft === 0 ? ' — <b>місць більше немає</b>' : '')
  ]);
}
