/* Юніт-тести чистої логіки цін — без бази й без HTTP */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculatePlan, type PromoRule } from '../src/domain/pricing.js';

const percent = (value: number, extra: Partial<PromoRule> = {}): PromoRule => ({
  code: 'TEST',
  type: 'PERCENT',
  value,
  minModules: null,
  minSubtotal: null,
  description: '',
  ...extra
});

describe('calculatePlan', () => {
  it('рахує тривалість і суму одного модуля', () => {
    const plan = calculatePlan({ modules: ['start'], lessonsPerWeek: 3, students: 1, extras: [] }, null);
    assert.partialDeepStrictEqual(plan, { totalLessons: 12, weeks: 4, subtotal: 1490, familyDiscount: 0, total: 1490, promo: null });
  });

  it('округлює тижні вгору', () => {
    const plan = calculatePlan({ modules: ['bots'], lessonsPerWeek: 4, students: 1, extras: [] }, null);
    assert.equal(plan.weeks, 5); // 18 уроків ÷ 4 = 4.5
  });

  it('множить модулі й опції на кількість учнів і дає 10 % від двох учнів', () => {
    const plan = calculatePlan({ modules: ['start'], lessonsPerWeek: 3, students: 2, extras: ['mentor', 'certificate'] }, null);
    assert.equal(plan.subtotal, (1490 + 500 + 300) * 2);
    assert.equal(plan.familyDiscount, 458);
    assert.equal(plan.total, 4580 - 458);
  });

  it('ігнорує повтори модулів і впорядковує їх як у каталозі', () => {
    const plan = calculatePlan({ modules: ['bots', 'start', 'bots'], lessonsPerWeek: 3, students: 1, extras: [] }, null);
    assert.deepStrictEqual(plan.modules.map((m) => m.key), ['start', 'bots']);
    assert.equal(plan.modulesPrice, 1490 + 2290);
  });

  it('застосовує відсотковий промокод до суми після знижки за кількох учнів', () => {
    const plan = calculatePlan({ modules: ['start', 'bots'], lessonsPerWeek: 3, students: 2, extras: ['mentor'] }, percent(20));
    assert.equal(plan.subtotal, 8560);
    assert.equal(plan.familyDiscount, 856);
    assert.partialDeepStrictEqual(plan.promo, { applied: true, amount: 1541 }); // 20 % від 7704
    assert.equal(plan.total, 6163);
  });

  it('не застосовує код, якщо модулів замало, і пояснює чому', () => {
    const plan = calculatePlan({ modules: ['start'], lessonsPerWeek: 3, students: 1, extras: [] }, percent(20, { minModules: 2 }));
    assert.partialDeepStrictEqual(plan.promo, { applied: false, amount: 0, reason: 'Діє від 2 модулів.' });
    assert.equal(plan.total, 1490);
  });

  it('не застосовує фіксований код нижче мінімальної суми', () => {
    const fixed: PromoRule = { ...percent(500), type: 'FIXED', minSubtotal: 2000 };
    const plan = calculatePlan({ modules: ['start'], lessonsPerWeek: 3, students: 1, extras: [] }, fixed);
    assert.partialDeepStrictEqual(plan.promo, { applied: false, reason: 'Діє від 2 000 ₴.' });
  });

  it('фіксована знижка ніколи не робить суму від’ємною', () => {
    const huge: PromoRule = { ...percent(100000), type: 'FIXED' };
    const plan = calculatePlan({ modules: ['start'], lessonsPerWeek: 3, students: 1, extras: [] }, huge);
    assert.equal(plan.promo?.amount, 1490);
    assert.equal(plan.total, 0);
  });
});
