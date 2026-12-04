/* Адмінка: вхід, захист маршрутів, заявки (фільтри, статус), реєстрації. Справжня тестова база. */

import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { ALLOWED_ORIGIN, makeApp, prisma, resetDb } from './helpers.js';
import { createAdminAuth } from '../src/auth/admin-auth.js';
import { loadConfig } from '../src/config.js';

beforeEach(resetDb);
after(() => prisma.$disconnect());

// Тестові значення — лише для цих тестів
const ADMIN = { password: 'test-admin-password', secret: 'test-secret-test-secret-test-secret-42' };
const NOW = new Date('2027-01-10T12:00:00Z');

const adminApp = (options = {}) => makeApp({ admin: ADMIN, now: () => NOW, ...options });

async function login(app: ReturnType<typeof makeApp>) {
  const res = await request(app).post('/api/admin/login').send({ password: ADMIN.password });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

async function seedLeads() {
  await prisma.lead.createMany({
    data: [
      { type: 'QUESTION', name: 'Ірина', email: 'iryna@example.com', phone: '+380501234567', topic: 'PRICE', message: 'Скільки коштує курс?', createdAt: new Date('2027-01-01T10:00:00Z') },
      { type: 'TRIAL', name: 'Максим', who: 'STUDENT', age: 15, contact: '@maksym', module: 'bots', createdAt: new Date('2027-01-02T10:00:00Z') },
      { type: 'TRIAL', name: 'Олена', who: 'PARENT', age: 14, contact: '+380671112233', module: 'start', status: 'DONE', createdAt: new Date('2027-01-03T10:00:00Z') }
    ]
  });
}

describe('налаштування адмінки', () => {
  const base = { DATABASE_URL: 'postgresql://a:b@localhost:5432/db' };

  it('секрет без пароля — сервер стартує, адмінка просто вимкнена (Render генерує секрет раніше)', () => {
    const config = loadConfig({ ...base, ADMIN_TOKEN_SECRET: 'x'.repeat(40) });
    assert.equal(config.ADMIN_PASSWORD, undefined);
  });

  it('пароль без секрету або закороткий пароль — помилка при старті', () => {
    assert.throws(() => loadConfig({ ...base, ADMIN_PASSWORD: 'p'.repeat(12) }), /ADMIN_TOKEN_SECRET/);
    assert.throws(() => loadConfig({ ...base, ADMIN_PASSWORD: 'short', ADMIN_TOKEN_SECRET: 'x'.repeat(40) }), /12 символів/);
  });
});

describe('вхід в адмінку', () => {
  it('з правильним паролем видає токен на 8 годин', async () => {
    const res = await request(adminApp()).post('/api/admin/login').send({ password: ADMIN.password });
    assert.equal(res.status, 200);
    assert.match(res.body.token, /^[\w-]+\.[\w-]+$/);
    assert.equal(res.body.expiresAt, new Date(NOW.getTime() + 8 * 3600_000).toISOString());
  });

  it('з неправильним паролем — 401', async () => {
    const res = await request(adminApp()).post('/api/admin/login').send({ password: 'wrong-password' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  });

  it('обмежує невдалі спроби, успішні не рахує', async () => {
    const app = adminApp({ loginLimit: 2 });
    await login(app);
    for (let i = 0; i < 2; i++) await request(app).post('/api/admin/login').send({ password: 'nope' });
    const res = await request(app).post('/api/admin/login').send({ password: ADMIN.password });
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'TOO_MANY_REQUESTS');
  });

  it('без налаштувань адмінка вимкнена — 503', async () => {
    const res = await request(makeApp()).post('/api/admin/login').send({ password: ADMIN.password });
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'ADMIN_DISABLED');
  });
});

describe('захист маршрутів', () => {
  it('без токена — 401', async () => {
    const res = await request(adminApp()).get('/api/admin/leads');
    assert.equal(res.status, 401);
  });

  it('з підробленим токеном — 401', async () => {
    const app = adminApp();
    const token = await login(app);
    const [payload] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', exp: Date.parse('2099-01-01') })).toString('base64url');
    for (const bad of [`${forged}.${token.split('.')[1]}`, `${payload}.xxx`, 'abc', `${token}.extra`]) {
      const res = await request(app).get('/api/admin/leads').set('Authorization', `Bearer ${bad}`);
      assert.equal(res.status, 401, bad);
    }
  });

  it('прострочений токен не приймається', () => {
    let now = NOW;
    const auth = createAdminAuth({ ...ADMIN, now: () => now, ttlMs: 1000 });
    const { token } = auth.issueToken();
    assert.equal(auth.verifyToken(token), true);
    now = new Date(NOW.getTime() + 1001);
    assert.equal(auth.verifyToken(token), false);
  });

  it('токен, підписаний іншим секретом, не підходить', () => {
    const other = createAdminAuth({ ...ADMIN, secret: 'another-secret-another-secret-another' });
    const auth = createAdminAuth(ADMIN);
    assert.equal(auth.verifyToken(other.issueToken().token), false);
  });

  it('CORS дозволяє сайту надсилати Authorization і PATCH', async () => {
    const res = await request(adminApp())
      .options('/api/admin/leads/1')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    assert.equal(res.status, 204);
    assert.match(String(res.headers['access-control-allow-methods']), /PATCH/);
    assert.match(String(res.headers['access-control-allow-headers']), /Authorization/);
  });
});

describe('заявки', () => {
  it('список: нові зверху, лічильники за статусами, без кешу', async () => {
    await seedLeads();
    const app = adminApp();
    const res = await request(app).get('/api/admin/leads').set('Authorization', `Bearer ${await login(app)}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(res.body.items.map((l: { name: string }) => l.name), ['Олена', 'Максим', 'Ірина']);
    assert.deepEqual(res.body.counts, { new: 2, in_progress: 0, done: 1 });
    assert.equal(res.body.total, 3);
    const iryna = res.body.items[2];
    assert.equal(iryna.type, 'question');
    assert.equal(iryna.topic, 'price');
    assert.equal(iryna.status, 'new');
  });

  it('фільтри за статусом і типом, сторінки', async () => {
    await seedLeads();
    const app = adminApp();
    const auth = `Bearer ${await login(app)}`;

    const trialNew = await request(app).get('/api/admin/leads?type=trial&status=new').set('Authorization', auth);
    assert.deepEqual(trialNew.body.items.map((l: { name: string }) => l.name), ['Максим']);
    assert.deepEqual(trialNew.body.counts, { new: 1, in_progress: 0, done: 1 });

    const page2 = await request(app).get('/api/admin/leads?pageSize=2&page=2').set('Authorization', auth);
    assert.deepEqual(page2.body.items.map((l: { name: string }) => l.name), ['Ірина']);

    const bad = await request(app).get('/api/admin/leads?status=archived').set('Authorization', auth);
    assert.equal(bad.status, 400);

    const badPage = await request(app).get('/api/admin/leads?page=-1&pageSize=500').set('Authorization', auth);
    assert.equal(badPage.status, 400);
    assert.deepEqual(badPage.body.error.fields, { page: 'Номер сторінки — від 1.', pageSize: 'Розмір сторінки — від 1 до 100.' });
  });

  it('зміна статусу заявки', async () => {
    await seedLeads();
    const lead = await prisma.lead.findFirstOrThrow({ where: { name: 'Максим' } });
    const app = adminApp();
    const auth = `Bearer ${await login(app)}`;

    const res = await request(app).patch(`/api/admin/leads/${lead.id}`).set('Authorization', auth).send({ status: 'in_progress' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'in_progress');
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status, 'IN_PROGRESS');

    const missing = await request(app).patch('/api/admin/leads/999999').set('Authorization', auth).send({ status: 'done' });
    assert.equal(missing.status, 404);
    const invalid = await request(app).patch(`/api/admin/leads/${lead.id}`).set('Authorization', auth).send({ status: 'spam' });
    assert.equal(invalid.status, 400);
  });
});

describe('реєстрації на інтенсив', () => {
  it('список і видалення звільняє місце', async () => {
    const app = adminApp();
    const auth = `Bearer ${await login(app)}`;
    const reg = await request(app)
      .post('/api/events/intensive-2027/registrations')
      .send({ name: 'Тест', age: 15, who: 'student', contact: '@test_reg', consent: true });
    assert.equal(reg.status, 201);

    const list = await request(app).get('/api/admin/events/intensive-2027/registrations').set('Authorization', auth);
    assert.equal(list.status, 200);
    assert.equal(list.body.event.seatsLeft, 29);
    assert.equal(list.body.items[0].contact, '@test_reg');
    assert.equal(list.body.items[0].who, 'student');

    const del = await request(app).delete(`/api/admin/registrations/${list.body.items[0].id}`).set('Authorization', auth);
    assert.equal(del.status, 204);
    const after = await request(app).get('/api/events/intensive-2027');
    assert.equal(after.body.seatsLeft, 30);

    const again = await request(app).delete(`/api/admin/registrations/${list.body.items[0].id}`).set('Authorization', auth);
    assert.equal(again.status, 404);
  });

  it('невідома подія — 404', async () => {
    const app = adminApp();
    const res = await request(app).get('/api/admin/events/nope/registrations').set('Authorization', `Bearer ${await login(app)}`);
    assert.equal(res.status, 404);
  });
});

describe('демо-вхід (лише перегляд)', () => {
  async function demoLogin(app: ReturnType<typeof makeApp>) {
    const res = await request(app).post('/api/admin/demo-login');
    assert.equal(res.status, 200);
    assert.equal(res.body.role, 'demo');
    return res.body.token as string;
  }

  it('видає демо-токен на 1 годину без пароля', async () => {
    const res = await request(adminApp()).post('/api/admin/demo-login');
    assert.equal(res.status, 200);
    assert.equal(res.body.role, 'demo');
    assert.equal(res.body.expiresAt, new Date(NOW.getTime() + 3600_000).toISOString());
  });

  it('звичайний вхід повертає роль admin', async () => {
    const res = await request(adminApp()).post('/api/admin/login').send({ password: ADMIN.password });
    assert.equal(res.body.role, 'admin');
  });

  it('заявки знеособлено: імена, контакти й текст приховано, решта лишається', async () => {
    await seedLeads();
    const app = adminApp();
    const res = await request(app).get('/api/admin/leads').set('Authorization', `Bearer ${await demoLogin(app)}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(res.body.counts, { new: 2, in_progress: 0, done: 1 });
    const [olena, maksym, iryna] = res.body.items;
    assert.equal(iryna.name, 'І•••');
    assert.equal(iryna.email, 'i•••@e•••.com');
    assert.equal(iryna.phone, '+380 •• ••• •• 67');
    assert.equal(iryna.message, 'Текст приховано в демо-режимі');
    assert.equal(iryna.topic, 'price');
    assert.equal(maksym.contact, '@m•••');
    assert.equal(maksym.age, 15);
    assert.equal(olena.contact, '+380 •• ••• •• 33');
    // жодне справжнє значення не потрапило у відповідь
    const raw = JSON.stringify(res.body);
    for (const secret of ['Ірина', 'iryna@example.com', '+380501234567', 'Скільки коштує', '@maksym', '+380671112233', 'Олена']) {
      assert.equal(raw.includes(secret), false, secret);
    }
  });

  it('реєстрації знеособлено', async () => {
    const app = adminApp();
    await request(app)
      .post('/api/events/intensive-2027/registrations')
      .send({ name: 'Тарас', age: 15, who: 'student', contact: '@taras_test', consent: true });
    const res = await request(app).get('/api/admin/events/intensive-2027/registrations').set('Authorization', `Bearer ${await demoLogin(app)}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.event.seatsLeft, 29);
    assert.equal(res.body.items[0].name, 'Т•••');
    assert.equal(res.body.items[0].contact, '@t•••');
  });

  it('зміни заборонено — 403, дані не змінюються', async () => {
    await seedLeads();
    const lead = await prisma.lead.findFirstOrThrow({ where: { name: 'Максим' } });
    const app = adminApp();
    const auth = `Bearer ${await demoLogin(app)}`;

    const patch = await request(app).patch(`/api/admin/leads/${lead.id}`).set('Authorization', auth).send({ status: 'done' });
    assert.equal(patch.status, 403);
    assert.equal(patch.body.error.code, 'DEMO_READ_ONLY');
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status, 'NEW');

    const reg = await prisma.registration.create({
      data: { event: { connect: { slug: 'intensive-2027' } }, name: 'Тест', age: 14, who: 'PARENT', contact: '@keep_me' }
    });
    const del = await request(app).delete(`/api/admin/registrations/${reg.id}`).set('Authorization', auth);
    assert.equal(del.status, 403);
    assert.ok(await prisma.registration.findUnique({ where: { id: reg.id } }));
  });

  it('демо-токен не можна «підвищити» до admin, змінивши payload', async () => {
    const app = adminApp();
    const [, signature] = (await demoLogin(app)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', exp: Date.parse('2099-01-01') })).toString('base64url');
    const res = await request(app).get('/api/admin/leads').set('Authorization', `Bearer ${forged}.${signature}`);
    assert.equal(res.status, 401);
  });

  it('невідома роль у підписаному токені не приймається', () => {
    const auth = createAdminAuth(ADMIN);
    const { token } = auth.issueToken('demo');
    assert.equal(auth.roleOf(token), 'demo');
    assert.equal(auth.roleOf(token.replace(/^[^.]+/, Buffer.from('{"sub":"root","exp":4102444800000}').toString('base64url'))), null);
  });

  it('можна вимкнути: ADMIN_DEMO=false → 403 DEMO_DISABLED', async () => {
    const res = await request(adminApp({ adminDemo: false })).post('/api/admin/demo-login');
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'DEMO_DISABLED');
    assert.equal(loadConfig({ DATABASE_URL: 'postgresql://a:b@localhost:5432/db', ADMIN_DEMO: 'false' }).ADMIN_DEMO, false);
    assert.equal(loadConfig({ DATABASE_URL: 'postgresql://a:b@localhost:5432/db' }).ADMIN_DEMO, true);
  });
});
