/* Правила полів — ті самі регулярні вирази й тексти помилок, що й на сайті (src/js/domain/validation.js),
   тож користувач бачить однакові повідомлення від браузера і від сервера. */

export const REGEX_NAME = /^[A-Za-zА-Яа-яҐЄІЇґєії]+(?:['’ʼ\- ][A-Za-zА-Яа-яҐЄІЇґєії]+)*$/;
export const REGEX_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const REGEX_PHONE = /^\+380\d{9}$/;
export const REGEX_TELEGRAM = /^@[A-Za-z0-9_]{5,32}$/;

export const TEXT_LIMITS = { nameMin: 2, nameMax: 50, messageMin: 10, messageMax: 1000 } as const;

/** «  Ірина   Марія » → «Ірина Марія» */
export const normalizeSpaces = (value: string) => value.trim().replace(/\s+/g, ' ');

/** 0XXXXXXXXX або 380XXXXXXXXX → +380XXXXXXXXX; пробіли, дужки й дефіси прибираються */
export function normalizePhone(value: string): string {
  const compact = value.trim().replace(/[\s()\-.]/g, '');
  if (/^0\d{9}$/.test(compact)) return '+38' + compact;
  if (/^380\d{9}$/.test(compact)) return '+' + compact;
  return compact;
}

/** Кожне правило: нормалізоване значення → текст помилки або '' */
export const rules = {
  name(v: string): string {
    if (!v) return 'Вкажи, як до тебе звертатися.';
    if (v.length < TEXT_LIMITS.nameMin) return "Ім'я має містити щонайменше 2 літери.";
    if (v.length > TEXT_LIMITS.nameMax) return "Ім'я задовге — до 50 символів.";
    if (!REGEX_NAME.test(v)) return 'Використовуй лише літери, апостроф або дефіс.';
    return '';
  },

  email(v: string): string {
    if (!v) return 'Вкажи email, щоб ми могли відповісти.';
    if (!v.includes('@')) return 'В адресі бракує символу @.';
    if (/[А-Яа-яҐЄІЇґєії]/.test(v)) return 'Email пишеться латиницею, наприклад name@example.com.';
    if (/\s/.test(v)) return 'Email не може містити пробілів.';
    if (v.includes('..') || !REGEX_EMAIL.test(v)) return 'Перевір формат: name@example.com.';
    return '';
  },

  phone(v: string): string {
    if (!v) return 'Вкажи номер телефону.';
    if (!REGEX_PHONE.test(v)) return 'Потрібен формат +380 і ще 9 цифр, наприклад +380501234567.';
    return '';
  },

  message(v: string): string {
    if (!v) return 'Напиши кілька слів про своє питання.';
    if (v.length < TEXT_LIMITS.messageMin) return `Повідомлення закоротке — ще ${TEXT_LIMITS.messageMin - v.length} симв. щонайменше.`;
    if (v.length > TEXT_LIMITS.messageMax) return 'Повідомлення задовге — до 1000 символів.';
    return '';
  },

  /** Telegram-нікнейм або телефон */
  contact(v: string): string {
    if (!v) return 'Вкажи нікнейм у Telegram або номер телефону.';
    if (v.startsWith('@')) return REGEX_TELEGRAM.test(v) ? '' : 'Нікнейм: @ і 5–32 латинські літери, цифри або _.';
    return REGEX_PHONE.test(v) ? '' : 'Телефон у форматі +380XXXXXXXXX або нікнейм @nickname.';
  }
};

/** Контакт у єдиному вигляді: нікнейм — у нижньому регістрі (Telegram їх не розрізняє), телефон — +380… */
export const normalizeContact = (value: string) => {
  const v = value.trim();
  return v.startsWith('@') ? v.toLowerCase() : normalizePhone(v);
};
