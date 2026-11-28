/* Сповіщення в Telegram: клієнт Bot API, тексти повідомлень, конфігурація й інтеграція з маршрутами.
   Справжній Telegram не викликається — замість fetch і нотифікатора підставляються підробки. */

import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { telegramNotifier, type Notifier } from '../src/notify/notifier.js';
import { escapeHtml } from '../src/notify/messages.js';
import { loadConfig } from '../src/config.js';
import { makeApp, prisma, resetDb } from './helpers.js';

const TOKEN = '123456789:AAEexampleexampleexampleexample-_x';
const BEFORE_EVENT = new Date('2027-01-10T12:00:00Z');

/** Нотифікатор, що запам'ятовує повідомлення замість надсилання */
function recorder(): Notifier & { messages: string[] } {
  const messages: string[] = [];
  return { messages, notify: async (html) => void messages.push(html) };
}

describe('telegramNotifier', () => {
  it('надсилає sendMessage з HTML-розміткою в потрібний чат', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    await telegramNotifier({ token: TOKEN, chatId: '42', fetchImpl: fakeFetch }).notify('<b>Привіт</b>');

    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
    assert.partialDeepStrictEqual(calls[0]!.body, { chat_id: '42', text: '<b>Привіт</b>', parse_mode: 'HTML' });
  });

  it('кидає зрозумілу помилку без токена в тексті, якщо Telegram відмовив', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), { status: 400 })) as unknown as typeof fetch;
    await assert.rejects(telegramNotifier({ token: TOKEN, chatId: '42', fetchImpl: fakeFetch }).notify('x'), (err: Error) => {
      assert.equal(err.message, 'Telegram відповів 400: Bad Request: chat not found');
      assert.ok(!err.message.includes(TOKEN));
      return true;
    });
  });
});

describe('Налаштування Telegram', () => {
  const base = { DATABASE_URL: 'postgresql://u:p@localhost:5433/db' };

  it('без токена й чату сповіщення просто вимкнені', () => {
    const config = loadConfig({ ...base, TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' });
    assert.equal(config.TELEGRAM_BOT_TOKEN, undefined);
  });

  it('не дає задати токен без id чату', () => {
    assert.throws(() => loadConfig({ ...base, TELEGRAM_BOT_TOKEN: TOKEN }), /задаються разом/);
  });

  it('відхиляє токен неправильного вигляду', () => {
    assert.throws(() => loadConfig({ ...base, TELEGRAM_BOT_TOKEN: 'abc', TELEGRAM_CHAT_ID: '42' }), /Токен бота/);
  });
});

describe('Тексти повідомлень', () => {
  it('екранують HTML, який увів користувач', () => {
    assert.equal(escapeHtml('<b>Ірина & Ко</b>'), '&lt;b&gt;Ірина &amp; Ко&lt;/b&gt;');
  });
});

describe('Сповіщення з маршрутів', () => {
  beforeEach(resetDb);
  after(() => prisma.$disconnect());

  it('про питання з форми «Контакти» — з іменем, темою й екранованим текстом', async () => {
    const notifier = recorder();
    await request(makeApp({ notifier }))
      .post('/api/leads')
      .send({
        type: 'question',
        name: 'Ірина',
        email: 'iryna@example.com',
        phone: '+380501234567',
        topic: 'price',
        message: 'Скільки коштує <курс> для двох?',
        agreement: true
      })
      .expect(201);

    assert.equal(notifier.messages.length, 1);
    const text = notifier.messages[0]!;
    assert.match(text, /Нове питання<\/b> · #1/);
    assert.match(text, /<b>Ім'я:<\/b> Ірина/);
    assert.match(text, /<b>Тема:<\/b> Вартість і промокоди/);
    assert.match(text, /Скільки коштує &lt;курс&gt; для двох\?/);
  });

  it('про пробний урок — з планом і сумою, перерахованою сервером', async () => {
    const notifier = recorder();
    await request(makeApp({ notifier }))
      .post('/api/leads')
      .send({
        type: 'trial',
        name: 'Максим',
        who: 'student',
        age: 15,
        contact: '@maksym_dev',
        module: 'bots',
        consent: true,
        plan: { modules: ['start'], lessonsPerWeek: 3, students: 1, promoCode: 'START10' }
      })
      .expect(201);

    const text = notifier.messages[0]!;
    assert.match(text, /Запис на пробний урок/);
    assert.match(text, /<a href="https:\/\/t\.me\/maksym_dev">@maksym_dev<\/a>/);
    assert.match(text, /<b>Модуль:<\/b> Створення ботів/);
    assert.match(text, /<b>Промокод:<\/b> START10 \(−149 ₴\)/);
    assert.match(text, /<b>До сплати:<\/b> 1 341 ₴/);
  });

  it('про реєстрацію на інтенсив — з кількістю зайнятих місць', async () => {
    const notifier = recorder();
    await request(makeApp({ notifier, now: () => BEFORE_EVENT }))
      .post('/api/events/intensive-2027/registrations')
      .send({ name: 'Олена', age: 14, who: 'parent', contact: '+380671112233', consent: true })
      .expect(201);

    assert.match(notifier.messages[0]!, /Реєстрація на ШІ-інтенсив PrompterMind/);
    assert.match(notifier.messages[0]!, /Зайнято 1 з 30 місць/);
  });

  it('не надсилає нічого, якщо заявка не пройшла перевірку або це бот', async () => {
    const notifier = recorder();
    const app = makeApp({ notifier });
    await request(app).post('/api/leads').send({ type: 'trial', name: 'A' }).expect(400);
    await request(app)
      .post('/api/leads')
      .send({ type: 'trial', name: 'Бот', who: 'student', age: 15, contact: '@spam_bot', consent: true, website: 'x' })
      .expect(201);
    assert.equal(notifier.messages.length, 0);
  });

  it('збій Telegram не заважає зберегти заявку', async () => {
    const broken: Notifier = { notify: async () => { throw new Error('Telegram недоступний'); } };
    const res = await request(makeApp({ notifier: broken }))
      .post('/api/leads')
      .send({ type: 'trial', name: 'Максим', who: 'student', age: 15, contact: '@maksym_dev', consent: true });
    assert.equal(res.status, 201);
    assert.equal(await prisma.lead.count(), 1);
  });
});
