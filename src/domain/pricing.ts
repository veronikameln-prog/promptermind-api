/* Розрахунок плану навчання — чисті функції, перенесені з сайту (src/js/domain/pricing.js).

   Тривалість = ⌈уроки обраних модулів ÷ уроків на тиждень⌉ тижнів.
   Вартість   = (ціна модулів + опції) × кількість учнів; від 2 учнів знижка 10 %;
                далі — промокод (його умови приходять із бази, а не з браузера).

   Вхідні дані вже перевірені схемою (src/schemas/quote.ts), тут лише арифметика. */

import { EXTRAS, FAMILY_DISCOUNT, MODULES, type ExtraKey, type ModuleKey } from './catalog.js';

export interface PromoRule {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minModules: number | null;
  minSubtotal: number | null;
  description: string;
}

export interface PlanInput {
  modules: ModuleKey[];
  lessonsPerWeek: number;
  students: number;
  extras: ExtraKey[];
}

export interface PromoResult {
  code: string;
  applied: boolean;
  amount: number;
  /** Чому код не діє (порожньо, якщо діє) */
  reason: string;
  description: string;
}

export interface Plan {
  modules: { key: ModuleKey; title: string; lessons: number; price: number }[];
  extras: { key: ExtraKey; title: string; price: number }[];
  lessonsPerWeek: number;
  students: number;
  totalLessons: number;
  weeks: number;
  modulesPrice: number;
  optionsPrice: number;
  subtotal: number;
  familyDiscount: number;
  promo: PromoResult | null;
  total: number;
  currency: 'UAH';
}

const formatUAH = (n: number) => new Intl.NumberFormat('uk-UA').format(n).replace(/ /g, ' ') + ' ₴';

/** Знижка за промокодом. amount — сума після знижки за кількох учнів. */
export function promoDiscount(promo: PromoRule, amount: number, modulesCount: number): Omit<PromoResult, 'code' | 'description'> {
  if (promo.minModules && modulesCount < promo.minModules) {
    return { applied: false, amount: 0, reason: `Діє від ${promo.minModules} модулів.` };
  }
  if (promo.minSubtotal && amount < promo.minSubtotal) {
    return { applied: false, amount: 0, reason: `Діє від ${formatUAH(promo.minSubtotal)}.` };
  }
  const value = promo.type === 'PERCENT' ? Math.round((amount * promo.value) / 100) : Math.min(promo.value, amount);
  return { applied: true, amount: value, reason: '' };
}

/** Повний розрахунок. Модулі без повторів, у порядку каталогу — щоб однаковий вибір давав однаковий результат. */
export function calculatePlan(input: PlanInput, promo: PromoRule | null): Plan {
  const keys = (Object.keys(MODULES) as ModuleKey[]).filter((k) => input.modules.includes(k));
  const modules = keys.map((k) => ({ key: k, title: MODULES[k].title, lessons: MODULES[k].lessons, price: MODULES[k].price }));
  const extras = (Object.keys(EXTRAS) as ExtraKey[])
    .filter((k) => input.extras.includes(k))
    .map((k) => ({ key: k, title: EXTRAS[k].title, price: EXTRAS[k].price }));

  const totalLessons = modules.reduce((sum, m) => sum + m.lessons, 0);
  const modulesPrice = modules.reduce((sum, m) => sum + m.price, 0);
  const optionsPrice = extras.reduce((sum, x) => sum + x.price, 0);
  const weeks = Math.ceil(totalLessons / input.lessonsPerWeek);
  const subtotal = (modulesPrice + optionsPrice) * input.students;
  const familyDiscount = input.students >= FAMILY_DISCOUNT.minStudents ? Math.round(subtotal * FAMILY_DISCOUNT.rate) : 0;

  const promoResult: PromoResult | null = promo
    ? { code: promo.code, description: promo.description, ...promoDiscount(promo, subtotal - familyDiscount, modules.length) }
    : null;

  const total = subtotal - familyDiscount - (promoResult?.amount ?? 0);

  return {
    modules,
    extras,
    lessonsPerWeek: input.lessonsPerWeek,
    students: input.students,
    totalLessons,
    weeks,
    modulesPrice,
    optionsPrice,
    subtotal,
    familyDiscount,
    promo: promoResult,
    total: Math.max(0, total),
    currency: 'UAH'
  };
}
