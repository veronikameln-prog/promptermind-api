/* Документація не повинна розходитися з кодом: кожен описаний маршрут існує,
   приклади запитів проходять справжні схеми, усі посилання $ref ведуть на наявні описи. */

import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp, prisma } from './helpers.js';
import { examples, openapi } from '../src/docs/openapi.js';
import { QuoteInput } from '../src/schemas/quote.js';
import { LeadInput } from '../src/schemas/lead.js';
import { RegistrationInput } from '../src/schemas/registration.js';
import { LeadStatusUpdate, LoginInput } from '../src/schemas/admin.js';

after(() => prisma.$disconnect());

const ADMIN = { password: 'test-admin-password', secret: 'test-secret-test-secret-test-secret-42' };
const app = makeApp({ admin: ADMIN });

describe('документація API', () => {
  it('віддає опис OpenAPI у JSON', async () => {
    const res = await request(app).get('/api/openapi.json');
    assert.equal(res.status, 200);
    assert.equal(res.body.openapi, '3.1.0');
    assert.ok(Object.keys(res.body.paths).length >= 10);
  });

  it('сторінка Swagger UI відкривається, корінь сервера веде на неї', async () => {
    const page = await request(app).get('/api/docs/');
    assert.equal(page.status, 200);
    assert.match(page.text, /swagger-ui/);

    const root = await request(app).get('/');
    assert.equal(root.status, 302);
    assert.equal(root.headers.location, '/api/docs/');
  });

  it('кожен описаний маршрут існує на сервері', async () => {
    for (const [path, operations] of Object.entries(openapi.paths)) {
      const url = path.replace('{slug}', 'intensive-2027').replace('{id}', '999999');
      for (const method of Object.keys(operations)) {
        const agent = request(app) as unknown as Record<string, (url: string) => request.Test>;
        const call = agent[method];
        assert.ok(call, `Невідомий метод ${method}`);
        const res = await call(url).send({});
        const missingRoute = res.status === 404 && res.body?.error?.message === 'Такого маршруту немає.';
        assert.ok(!missingRoute, `${method.toUpperCase()} ${path} описано, але маршруту немає`);
      }
    }
  });

  it('приклади запитів проходять справжні схеми', () => {
    QuoteInput.parse(examples.quote);
    LeadInput.parse(examples.questionLead);
    LeadInput.parse(examples.trialLead);
    RegistrationInput.parse(examples.registration);
    LoginInput.parse(examples.login);
    LeadStatusUpdate.parse(examples.leadStatus);
  });

  it('усі $ref ведуть на наявні описи', () => {
    const refs = JSON.stringify(openapi).match(/#\/components\/(schemas|parameters)\/\w+/g) ?? [];
    const components = openapi.components as unknown as Record<string, Record<string, unknown>>;
    for (const ref of new Set(refs)) {
      const [, , group, name] = ref.split('/');
      assert.ok(components[group!]?.[name!], `Немає ${ref}`);
    }
  });
});
