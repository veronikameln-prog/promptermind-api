/* Каталог курсу — ті самі дані, що й у src/js/domain/catalog.js на сайті.
   Промокодів тут немає: вони в базі й перевіряються лише на сервері. */

export const MODULES = {
  start: { key: 'start', title: 'Старт у ШІ', lessons: 12, price: 1490, weeks: 4 },
  bots: { key: 'bots', title: 'Створення ботів', lessons: 18, price: 2290, weeks: 6 },
  prompting: { key: 'prompting', title: 'Просунутий промптинг', lessons: 24, price: 2990, weeks: 8 }
} as const;

export type ModuleKey = keyof typeof MODULES;
export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

/** Додаткові опції (ціна — на одного учня) */
export const EXTRAS = {
  mentor: { key: 'mentor', title: 'Особистий наставник', price: 500 },
  certificate: { key: 'certificate', title: 'Сертифікат', price: 300 }
} as const;

export type ExtraKey = keyof typeof EXTRAS;
export const EXTRA_KEYS = Object.keys(EXTRAS) as ExtraKey[];

/** Знижка за кількох учнів */
export const FAMILY_DISCOUNT = { minStudents: 2, rate: 0.1 } as const;

/** Допустимі значення лічильників планувальника */
export const LIMITS = {
  lessonsPerWeek: { min: 1, max: 7 },
  students: { min: 1, max: 5 }
} as const;
