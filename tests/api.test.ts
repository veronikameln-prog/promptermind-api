/* Інтеграційні тести: справжній Express-застосунок + справжня PostgreSQL (тестова база). */

import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { ALLOWED_ORIGIN, makeApp, prisma, resetDb } from './helpers.js';

beforeEach(resetDb);
after(() => prisma.$disconnect());

const BEFORE_EVENT = new Date('2027-01-10T12:00:00Z');
const AFTER_START = new Date('2027-03-21T09:00:00Z');

const question = {
  type: 'question',
  name: 'Ірина',
  email: 'iryna@example.com',
  phone: '050 123 45 67',
  topic: 'price',
  message: 'Скільки коштує курс для двох дітей?',
  agreement: true
};

const trial = {
  type: 'trial',
  name: 'Максим',
  who: 'student',
  age: 15,
  contact: '@maksym_dev',
  module: 'bots',
  consent: true
};

const registration = { name: 'Олена', age: 14, who: 'parent', contact: '+380671112233', consent: true };
const REGISTER = '/api/events/intensive-2027/registrations';

describe('GET /api/health', () => {
  it('повідомляє, що сервер і база працюють', async () => {
    const res = await request(makeApp()).get('/api/health');
    assert.equal(res.status, 200);
    assert.partialDeepStrictEqual(res.body, { status: 'ok', db: 'ok' });
  });
});

describe('POST /api/quote', () => {
  it('рахує план із промокодом із бази (регістр і пробіли в коді не важливі)', async () => {
    const res = await request(makeApp())
      .post('/api/quote')
      .send({ modules: ['start', 'bots'], lessonsPerWeek: 3, students: 2, extras: ['mentor'], promoCode: ' duo20 ' });
    assert.equal(res.status, 200);
    assert.partialDeepStrictEqual(res.body, { weeks: 10, subtotal: 8560, familyDiscount: 856, total: 6163 });
    assert.partialDeepStrictEqual(res.body.promo, { code: 'DUO20', applied: true, amount: 1541 });
  });

  it('невідомий або вимкнений промокод не ламає розрахунок', async () => {
    await prisma.promoCode.update({ where: { code: 'START10' }, data: { active: false } });
    for (const promoCode of ['NOPE', 'START10']) {
      const res = await request(makeApp()).post('/api/quote').send({ modules: ['start'], lessonsPerWeek: 3, students: 1, promoCode });
      assert.equal(res.status, 200);
      assert.equal(res.body.total, 1490);
      assert.partialDeepStrictEqual(res.body.promo, { applied: false, reason: 'Такого промокоду немає або він уже не діє.' });
    }
  });

  it('повертає помилки полів українською', async () => {
    const res = await request(makeApp()).post('/api/quote').send({ modules: [], lessonsPerWeek: 0, students: 2.5 });
    assert.equal(res.status, 400);
    assert.partialDeepStrictEqual(res.body.error, {
      code: 'VALIDATION_ERROR',
      fields: {
        modules: 'Обери хоча б один модуль.',
        lessonsPerWeek: 'Введіть кількість уроків від 1 до 7.',
        students: 'Введіть ціле число від 1 до 5.'
      }
    });
  });

  it('відповідає 400 на зламаний JSON', async () => {
    const res = await request(makeApp()).post('/api/quote').set('content-type', 'application/json').send('{"modules":');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });

  it('обмежує кількість розрахунків з однієї адреси', async () => {
    const app = makeApp({ quoteLimit: 2 });
    const plan = { modules: ['start'], lessonsPerWeek: 3, students: 1 };
    await request(app).post('/api/quote').send(plan).expect(200);
    await request(app).post('/api/quote').send(plan).expect(200);
    const res = await request(app).post('/api/quote').send(plan);
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'TOO_MANY_REQUESTS');
  });
});

describe('POST /api/leads', () => {
  it('зберігає питання з форми «Контакти» й нормалізує ім’я та телефон', async () => {
    const res = await request(makeApp()).post('/api/leads').send({ ...question, name: '  Ірина   Марія ' });
    assert.equal(res.status, 201);
    const [lead] = await prisma.lead.findMany();
    assert.partialDeepStrictEqual(lead, { type: 'QUESTION', status: 'NEW', name: 'Ірина Марія', phone: '+380501234567', topic: 'PRICE' });
  });

  it('перераховує план на сервері — ціну з браузера не приймає', async () => {
    const res = await request(makeApp())
      .post('/api/leads')
      .send({ ...trial, plan: { modules: ['start'], lessonsPerWeek: 3, students: 1, promoCode: 'START10', total: 1 } });
    assert.equal(res.status, 201);
    assert.equal(res.body.quote.total, 1341); // 1490 − 10 %
    const lead = await prisma.lead.findFirstOrThrow();
    assert.partialDeepStrictEqual(lead, { type: 'TRIAL', who: 'STUDENT', age: 15, contact: '@maksym_dev', module: 'bots' });
    assert.equal((lead.quote as { total: number }).total, 1341);
  });

  it('показує, які поля заповнено неправильно', async () => {
    const res = await request(makeApp())
      .post('/api/leads')
      .send({ type: 'trial', name: 'A', who: 'cat', age: 12, contact: '@ab', consent: false });
    assert.equal(res.status, 400);
    assert.deepStrictEqual(res.body.error.fields, {
      name: "Ім'я має містити щонайменше 2 літери.",
      who: 'Обери, хто заповнює: учень чи батьки.',
      age: 'Курс для підлітків 13–17 років.',
      contact: 'Нікнейм: @ і 5–32 латинські літери, цифри або _.',
      consent: 'Потрібна згода на обробку контактних даних.'
    });
  });

  it('відхиляє невідомий тип заявки', async () => {
    const res = await request(makeApp()).post('/api/leads').send({ type: 'spam' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('на тіло, що не є JSON-об’єктом, відповідає українською', async () => {
    const app = makeApp();
    for (const send of [(r: request.Test) => r.send([]), (r: request.Test) => r.send('name=Ірина'), (r: request.Test) => r]) {
      const res = await send(request(app).post('/api/leads'));
      assert.equal(res.status, 400);
      assert.deepEqual(res.body.error.fields, { _: 'Тіло запиту має бути JSON-об’єктом.' });
    }
  });

  it('навіть повідомлення без власного тексту в схемі — не англійською', async () => {
    // extras рядком замість масиву: для цього випадку власного тексту немає → запасне повідомлення Zod (українська локаль)
    const res = await request(makeApp()).post('/api/quote').send({ modules: ['start'], lessonsPerWeek: 3, students: 1, extras: 'mentor' });
    assert.equal(res.status, 400);
    for (const message of Object.values(res.body.error.fields) as string[]) {
      assert.doesNotMatch(message, /\b(Invalid|Too|expected|received)\b/);
    }
  });

  it('тихо ігнорує ботів, що заповнили поле-пастку', async () => {
    const res = await request(makeApp()).post('/api/leads').send({ ...question, website: 'http://spam.example' });
    assert.equal(res.status, 201);
    assert.equal(await prisma.lead.count(), 0);
  });

  it('обмежує кількість заявок з однієї адреси', async () => {
    const app = makeApp({ writeLimit: 2 });
    await request(app).post('/api/leads').send(question).expect(201);
    await request(app).post('/api/leads').send(question).expect(201);
    const res = await request(app).post('/api/leads').send(question);
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'TOO_MANY_REQUESTS');
  });
});

describe('Інтенсив: /api/events/:slug', () => {
  it('показує подію й вільні місця', async () => {
    const res = await request(makeApp({ now: () => BEFORE_EVENT })).get('/api/events/intensive-2027');
    assert.equal(res.status, 200);
    assert.partialDeepStrictEqual(res.body, {
      city: 'Львів',
      capacity: 30,
      seatsLeft: 30,
      registrationOpen: true,
      startsAt: '2027-03-21T08:00:00.000Z'
    });
  });

  it('відповідає 404 на невідому подію', async () => {
    const res = await request(makeApp()).get('/api/events/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  it('реєструє учасника й зменшує кількість місць', async () => {
    const app = makeApp({ now: () => BEFORE_EVENT });
    const res = await request(app).post(REGISTER).send(registration);
    assert.equal(res.status, 201);
    assert.deepStrictEqual(res.body, { status: 'registered', seatsLeft: 29 });
    const event = await request(app).get('/api/events/intensive-2027');
    assert.equal(event.body.seatsLeft, 29);
  });

  it('не дає зареєструватися двічі з тим самим контактом, навіть записаним інакше', async () => {
    const app = makeApp({ now: () => BEFORE_EVENT });
    await request(app).post(REGISTER).send(registration).expect(201);
    const res = await request(app).post(REGISTER).send({ ...registration, contact: '067 111 22 33' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'ALREADY_REGISTERED');
  });

  it('закриває реєстрацію, коли подія почалася', async () => {
    const app = makeApp({ now: () => AFTER_START });
    const res = await request(app).post(REGISTER).send(registration);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'REGISTRATION_CLOSED');
    const event = await request(app).get('/api/events/intensive-2027');
    assert.equal(event.body.registrationOpen, false);
  });

  it('не перевищує ліміт місць навіть при одночасних запитах', async () => {
    await prisma.event.update({ where: { slug: 'intensive-2027' }, data: { capacity: 2 } });
    const app = makeApp({ now: () => BEFORE_EVENT });
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => request(app).post(REGISTER).send({ ...registration, contact: `+38067111223${i}` }))
    );
    const statuses = results.map((r) => r.status).sort();
    assert.deepStrictEqual(statuses, [201, 201, 409, 409, 409]);
    assert.equal(await prisma.registration.count(), 2);
  });
});

describe('Безпека й загальне', () => {
  it('дозволяє CORS лише для сайту', async () => {
    const allowed = await request(makeApp()).get('/api/health').set('Origin', ALLOWED_ORIGIN);
    assert.equal(allowed.headers['access-control-allow-origin'], ALLOWED_ORIGIN);
    const other = await request(makeApp()).get('/api/health').set('Origin', 'https://evil.example');
    assert.equal(other.headers['access-control-allow-origin'], undefined);
  });

  it('відповідає 404 у тому ж форматі на невідомий маршрут', async () => {
    const res = await request(makeApp()).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});
