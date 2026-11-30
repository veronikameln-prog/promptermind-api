/* Опис API у форматі OpenAPI 3.1 — з нього Swagger UI малює сторінку /api/docs.
   Тести (tests/docs.test.ts) перевіряють, що кожен описаний маршрут справді існує,
   а приклади запитів проходять ті самі Zod-схеми, що й справжні запити. */

const error = (code: string, message: string, fields?: Record<string, string>) => ({
  value: { error: { code, message, ...(fields && { fields }) } }
});

const json = (schema: object, examples?: Record<string, { summary?: string; value: unknown }>) => ({
  content: { 'application/json': { schema, ...(examples && { examples }) } }
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const errorResponse = (description: string, examples: Record<string, { value: unknown }>) => ({ description, ...json(ref('Error'), examples) });

const validationError = errorResponse('Невірні дані: `fields` — повідомлення для кожного поля', {
  validation: error('VALIDATION_ERROR', 'Перевір поля форми.', { name: "Ім'я має містити щонайменше 2 літери.", contact: 'Нікнейм: @ і 5–32 латинські літери, цифри або _.' })
});
const tooMany = errorResponse('Забагато запитів з однієї IP', { limit: error('TOO_MANY_REQUESTS', 'Забагато спроб. Спробуй за кілька хвилин.') });
const unauthorized = errorResponse('Немає токена або він прострочений', { unauthorized: error('UNAUTHORIZED', 'Потрібно увійти в адмінку.') });

const adminSecurity = [{ adminToken: [] }];

/** Приклади запитів — ті самі об'єкти використовують тести */
export const examples = {
  quote: { modules: ['start', 'bots'], lessonsPerWeek: 3, students: 2, extras: ['mentor'], promoCode: 'DUO20' },
  questionLead: {
    type: 'question', name: 'Ірина', email: 'iryna@example.com', phone: '050 123 45 67',
    topic: 'price', message: 'Скільки коштує курс для двох дітей?', agreement: true
  },
  trialLead: {
    type: 'trial', name: 'Максим', who: 'student', age: 15, contact: '@maksym_dev', module: 'bots', consent: true,
    plan: { modules: ['bots'], lessonsPerWeek: 2, students: 1, extras: [], promoCode: 'START10' }
  },
  registration: { name: 'Олена', age: 14, who: 'parent', contact: '+380671112233', consent: true },
  login: { password: 'твій-пароль-адмінки' },
  leadStatus: { status: 'in_progress' }
} as const;

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'PrompterMind API',
    version: '0.2.0',
    description: [
      'Бекенд лендингу [PrompterMind](https://veronikameln-prog.github.io/promptermind-new/) — AI-курсу для підлітків.',
      '',
      '- Заявки з форм сайту, серверний розрахунок ціни з промокодами, реєстрація на інтенсив із лімітом місць.',
      '- Сповіщення про нові заявки в Telegram, адмінка з авторизацією.',
      '- Усі помилки — в одному форматі: `{ "error": { "code", "message", "fields" } }`.',
      '',
      '**Увага:** кнопка «Try it out» надсилає справжні запити. `POST /api/leads` і реєстрація створюють справжні записи — для експериментів краще `POST /api/quote`.',
      '',
      'Безкоштовний сервер засинає без запитів — перша відповідь після паузи може йти до хвилини.',
      '',
      'Код: [github.com/veronikameln-prog/promptermind-api](https://github.com/veronikameln-prog/promptermind-api)'
    ].join('\n')
  },
  servers: [{ url: '/', description: 'Цей сервер' }],
  tags: [
    { name: 'Сервіс', description: 'Стан сервера' },
    { name: 'Ціни', description: 'Калькулятор плану навчання' },
    { name: 'Заявки', description: 'Форми «Контакти» і «Запис на пробний урок»' },
    { name: 'Інтенсив', description: 'Офлайн-подія з обмеженою кількістю місць' },
    { name: 'Адмінка', description: 'Потрібен токен: спершу `POST /api/admin/login` (або `POST /api/admin/demo-login` — лише перегляд, дані знеособлено), потім кнопка **Authorize** вгорі' }
  ],
  paths: {
    '/api/health': {
      get: {
        tags: ['Сервіс'],
        summary: 'Сервер і база працюють',
        responses: {
          200: { description: 'Усе гаразд', ...json(ref('Health'), { ok: { value: { status: 'ok', db: 'ok', time: '2027-01-10T12:00:00.000Z' } } }) }
        }
      }
    },
    '/api/quote': {
      post: {
        tags: ['Ціни'],
        summary: 'Розрахунок плану навчання',
        description: 'Модулі, темп, кількість учнів, опції й промокод → тижні, знижки й підсумкова сума. Ціни й промокоди — лише на сервері.\n\nПромокоди для перевірки: `START10`, `FRIEND15`, `DUO20` (від 2 модулів), `MINUS500` (від 2 000 ₴). Від 2 учнів — сімейна знижка 10 %.\n\nНевідомий чи прострочений промокод — не помилка: сума рахується без нього, а в `promo.reason` пояснення.',
        requestBody: { required: true, ...json(ref('QuoteInput'), { promo: { summary: 'Два модулі, двоє учнів, промокод', value: examples.quote } }) },
        responses: {
          200: { description: 'Розрахований план', ...json(ref('Plan')) },
          400: validationError
        }
      }
    },
    '/api/leads': {
      post: {
        tags: ['Заявки'],
        summary: 'Нова заявка з сайту',
        description: 'Тип визначає поле `type`:\n- `question` — форма «Контакти» (email, телефон, тема, повідомлення);\n- `trial` — запис на пробний урок, можна додати `plan` з калькулятора (сума перераховується на сервері).\n\nПісля збереження в базу у фоні йде сповіщення в Telegram. Ліміт — 10 записів за 15 хвилин з однієї IP.',
        requestBody: {
          required: true,
          ...json({ oneOf: [ref('QuestionLead'), ref('TrialLead')], discriminator: { propertyName: 'type' } }, {
            question: { summary: 'Питання з форми «Контакти»', value: examples.questionLead },
            trial: { summary: 'Пробний урок із планом', value: examples.trialLead }
          })
        },
        responses: {
          201: { description: 'Заявку прийнято', ...json(ref('LeadCreated')) },
          400: validationError,
          429: tooMany
        }
      }
    },
    '/api/events/{slug}': {
      get: {
        tags: ['Інтенсив'],
        summary: 'Подія і вільні місця',
        parameters: [{ $ref: '#/components/parameters/EventSlug' }],
        responses: {
          200: { description: 'Подія', ...json(ref('Event')) },
          404: errorResponse('Подію не знайдено', { notFound: error('NOT_FOUND', 'Такої події немає.') })
        }
      }
    },
    '/api/events/{slug}/registrations': {
      post: {
        tags: ['Інтенсив'],
        summary: 'Реєстрація на подію',
        description: 'Місця рахуються в транзакції з блокуванням рядка події — дві одночасні реєстрації на останнє місце не пройдуть обидві. Один контакт — одна реєстрація.',
        parameters: [{ $ref: '#/components/parameters/EventSlug' }],
        requestBody: { required: true, ...json(ref('RegistrationInput'), { parent: { summary: 'Реєструють батьки', value: examples.registration } }) },
        responses: {
          201: { description: 'Місце заброньовано', ...json(ref('Registered')) },
          400: validationError,
          404: errorResponse('Подію не знайдено', { notFound: error('NOT_FOUND', 'Такої події немає.') }),
          409: errorResponse('Реєстрація неможлива', {
            full: error('EVENT_FULL', 'На жаль, вільних місць уже немає.'),
            closed: error('REGISTRATION_CLOSED', 'Реєстрацію закрито — подія вже почалася або відбулася.'),
            duplicate: error('ALREADY_REGISTERED', 'З цим контактом уже є реєстрація на подію.')
          }),
          429: tooMany
        }
      }
    },
    '/api/admin/login': {
      post: {
        tags: ['Адмінка'],
        summary: 'Вхід за паролем',
        description: 'Повертає токен на 8 годин. Його треба вставити в **Authorize** вгорі сторінки. Невдалі спроби обмежені: 5 за 15 хвилин з однієї IP.',
        requestBody: { required: true, ...json(ref('LoginInput'), { login: { value: examples.login } }) },
        responses: {
          200: { description: 'Токен', ...json(ref('Token')) },
          400: validationError,
          401: errorResponse('Неправильний пароль', { wrong: error('UNAUTHORIZED', 'Неправильний пароль.') }),
          429: tooMany,
          503: errorResponse('Адмінку не налаштовано (немає ADMIN_PASSWORD)', { disabled: error('ADMIN_DISABLED', 'Адмінку не налаштовано на сервері.') })
        }
      }
    },
    '/api/admin/demo-login': {
      post: {
        tags: ['Адмінка'],
        summary: 'Демо-вхід без пароля (лише перегляд)',
        description: 'Для відвідувачів портфоліо. Токен на 1 годину з роллю `demo`: списки заявок і реєстрацій доступні, але імена, email, телефони, Telegram і тексти повідомлень знеособлено, а зміна статусу й видалення повертають 403 `DEMO_READ_ONLY`. Ліміт: 30 токенів за 15 хвилин з однієї IP. Вимикається змінною `ADMIN_DEMO=false`.',
        responses: {
          200: { description: 'Демо-токен', ...json(ref('Token')) },
          403: errorResponse('Демо-вхід вимкнено (ADMIN_DEMO=false)', { disabled: error('DEMO_DISABLED', 'Демо-вхід вимкнено на сервері.') }),
          429: tooMany,
          503: errorResponse('Адмінку не налаштовано', { disabled: error('ADMIN_DISABLED', 'Адмінку не налаштовано на сервері.') })
        }
      }
    },
    '/api/admin/leads': {
      get: {
        tags: ['Адмінка'],
        summary: 'Заявки: фільтри, сторінки, лічильники',
        security: adminSecurity,
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['new', 'in_progress', 'done'] }, description: 'Без параметра — усі' },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['question', 'trial'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }
        ],
        responses: {
          200: { description: 'Сторінка заявок (нові зверху)', ...json(ref('LeadPage')) },
          400: validationError,
          401: unauthorized
        }
      }
    },
    '/api/admin/leads/{id}': {
      patch: {
        tags: ['Адмінка'],
        summary: 'Змінити статус заявки',
        security: adminSecurity,
        parameters: [{ $ref: '#/components/parameters/Id' }],
        requestBody: { required: true, ...json(ref('LeadStatusUpdate'), { inProgress: { value: examples.leadStatus } }) },
        responses: {
          200: { description: 'Оновлена заявка', ...json(ref('Lead')) },
          400: validationError,
          401: unauthorized,
          403: errorResponse('Демо-режим: зміни вимкнено', { demo: error('DEMO_READ_ONLY', 'У демо-режимі можна лише переглядати — зміни вимкнено.') }),
          404: errorResponse('Заявку не знайдено', { notFound: error('NOT_FOUND', 'Заявку не знайдено.') })
        }
      }
    },
    '/api/admin/events/{slug}/registrations': {
      get: {
        tags: ['Адмінка'],
        summary: 'Реєстрації на подію',
        security: adminSecurity,
        parameters: [{ $ref: '#/components/parameters/EventSlug' }],
        responses: {
          200: { description: 'Подія й список реєстрацій (нові зверху)', ...json(ref('RegistrationList')) },
          401: unauthorized,
          404: errorResponse('Подію не знайдено', { notFound: error('NOT_FOUND', 'Подію не знайдено.') })
        }
      }
    },
    '/api/admin/registrations/{id}': {
      delete: {
        tags: ['Адмінка'],
        summary: 'Видалити реєстрацію (місце звільняється)',
        security: adminSecurity,
        parameters: [{ $ref: '#/components/parameters/Id' }],
        responses: {
          204: { description: 'Видалено' },
          401: unauthorized,
          403: errorResponse('Демо-режим: зміни вимкнено', { demo: error('DEMO_READ_ONLY', 'У демо-режимі можна лише переглядати — зміни вимкнено.') }),
          404: errorResponse('Реєстрацію не знайдено', { notFound: error('NOT_FOUND', 'Реєстрацію не знайдено.') })
        }
      }
    }
  },
  components: {
    securitySchemes: {
      adminToken: { type: 'http', scheme: 'bearer', description: 'Токен з `POST /api/admin/login`' }
    },
    parameters: {
      EventSlug: { name: 'slug', in: 'path', required: true, schema: { type: 'string', example: 'intensive-2027' }, description: 'Ідентифікатор події' },
      Id: { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', description: 'Машинний код: VALIDATION_ERROR, NOT_FOUND, EVENT_FULL…' },
              message: { type: 'string', description: 'Текст для людини' },
              fields: { type: 'object', additionalProperties: { type: 'string' }, description: 'Помилки окремих полів' }
            }
          }
        }
      },
      Health: {
        type: 'object',
        properties: { status: { const: 'ok' }, db: { const: 'ok' }, time: { type: 'string', format: 'date-time' } }
      },
      ModuleKey: { type: 'string', enum: ['start', 'bots', 'prompting'], description: 'start — «Старт у ШІ», bots — «Створення ботів», prompting — «Просунутий промптинг»' },
      QuoteInput: {
        type: 'object',
        required: ['modules', 'lessonsPerWeek', 'students'],
        properties: {
          modules: { type: 'array', items: ref('ModuleKey'), minItems: 1, uniqueItems: true },
          lessonsPerWeek: { type: 'integer', minimum: 1, maximum: 7 },
          students: { type: 'integer', minimum: 1, maximum: 5 },
          extras: { type: 'array', items: { type: 'string', enum: ['mentor', 'certificate'] }, default: [] },
          promoCode: { type: 'string', maxLength: 20 }
        }
      },
      Plan: {
        type: 'object',
        properties: {
          modules: { type: 'array', items: { type: 'object', properties: { key: ref('ModuleKey'), title: { type: 'string' }, lessons: { type: 'integer' }, price: { type: 'integer' } } } },
          extras: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, title: { type: 'string' }, price: { type: 'integer' } } } },
          lessonsPerWeek: { type: 'integer' },
          students: { type: 'integer' },
          totalLessons: { type: 'integer' },
          weeks: { type: 'integer' },
          modulesPrice: { type: 'integer' },
          optionsPrice: { type: 'integer' },
          subtotal: { type: 'integer', description: 'До знижок, за всіх учнів' },
          familyDiscount: { type: 'integer', description: '10 % від 2 учнів' },
          promo: {
            type: ['object', 'null'],
            properties: { code: { type: 'string' }, description: { type: 'string' }, applied: { type: 'boolean' }, amount: { type: 'integer' }, reason: { type: 'string', description: 'Чому не застосовано' } }
          },
          total: { type: 'integer' },
          currency: { const: 'UAH' }
        },
        example: {
          modules: [{ key: 'start', title: 'Старт у ШІ', lessons: 12, price: 1490 }, { key: 'bots', title: 'Створення ботів', lessons: 18, price: 2290 }],
          extras: [{ key: 'mentor', title: 'Особистий наставник', price: 500 }],
          lessonsPerWeek: 3, students: 2, totalLessons: 30, weeks: 10, modulesPrice: 3780, optionsPrice: 500,
          subtotal: 8560, familyDiscount: 856,
          promo: { code: 'DUO20', description: '−20 % при виборі від 2 модулів', applied: true, amount: 1541, reason: '' },
          total: 6163, currency: 'UAH'
        }
      },
      Contact: { type: 'string', description: 'Telegram-нікнейм `@nickname` або телефон (будь-який запис номера приводиться до `+380XXXXXXXXX`)', example: '@maksym_dev' },
      QuestionLead: {
        type: 'object',
        required: ['type', 'name', 'email', 'phone', 'topic', 'message', 'agreement'],
        properties: {
          type: { const: 'question' },
          name: { type: 'string', minLength: 2, maxLength: 50 },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', description: 'Український номер; «050 123 45 67» → «+380501234567»' },
          topic: { type: 'string', enum: ['trial', 'module', 'price', 'other'] },
          message: { type: 'string', minLength: 10, maxLength: 1000 },
          agreement: { const: true, description: 'Згода на обробку даних' },
          website: { type: 'string', description: 'Поле-пастка для ботів: людина лишає порожнім' }
        }
      },
      TrialLead: {
        type: 'object',
        required: ['type', 'name', 'who', 'age', 'contact', 'consent'],
        properties: {
          type: { const: 'trial' },
          name: { type: 'string', minLength: 2, maxLength: 50 },
          who: { type: 'string', enum: ['student', 'parent'], description: 'Хто заповнює' },
          age: { type: 'integer', minimum: 13, maximum: 17 },
          contact: ref('Contact'),
          module: { type: 'string', enum: ['start', 'bots', 'prompting', 'unknown'], default: 'unknown' },
          consent: { const: true },
          plan: ref('QuoteInput'),
          website: { type: 'string' }
        }
      },
      LeadCreated: {
        type: 'object',
        properties: { status: { const: 'received' }, quote: { oneOf: [ref('Plan'), { type: 'null' }], description: 'Перерахований план, якщо його надіслали' } }
      },
      Event: {
        type: 'object',
        properties: {
          slug: { type: 'string' }, title: { type: 'string' }, city: { type: 'string' }, address: { type: 'string' },
          startsAt: { type: 'string', format: 'date-time' }, endsAt: { type: 'string', format: 'date-time' },
          capacity: { type: 'integer' }, seatsLeft: { type: 'integer' }, registrationOpen: { type: 'boolean' }
        },
        example: {
          slug: 'intensive-2027', title: 'ШІ-інтенсив PrompterMind', city: 'Львів', address: 'вул. Степана Бандери, 12',
          startsAt: '2027-03-21T08:00:00.000Z', endsAt: '2027-03-21T15:00:00.000Z', capacity: 30, seatsLeft: 30, registrationOpen: true
        }
      },
      RegistrationInput: {
        type: 'object',
        required: ['name', 'age', 'who', 'contact', 'consent'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 50, description: "Ім'я учасника" },
          age: { type: 'integer', minimum: 13, maximum: 17 },
          who: { type: 'string', enum: ['student', 'parent'] },
          contact: ref('Contact'),
          consent: { const: true },
          website: { type: 'string' }
        }
      },
      Registered: { type: 'object', properties: { status: { const: 'registered' }, seatsLeft: { type: 'integer' } } },
      LoginInput: { type: 'object', required: ['password'], properties: { password: { type: 'string', format: 'password' } } },
      Token: { type: 'object', properties: { token: { type: 'string' }, expiresAt: { type: 'string', format: 'date-time' }, role: { type: 'string', enum: ['admin', 'demo'] } } },
      Lead: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          type: { type: 'string', enum: ['question', 'trial'] },
          status: { type: 'string', enum: ['new', 'in_progress', 'done'] },
          name: { type: 'string' },
          email: { type: ['string', 'null'] }, phone: { type: ['string', 'null'] },
          topic: { type: ['string', 'null'], enum: ['trial', 'module', 'price', 'other', null] },
          message: { type: ['string', 'null'] },
          who: { type: ['string', 'null'], enum: ['student', 'parent', null] },
          age: { type: ['integer', 'null'] }, contact: { type: ['string', 'null'] }, module: { type: ['string', 'null'] },
          quote: { oneOf: [ref('Plan'), { type: 'null' }] },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      LeadPage: {
        type: 'object',
        properties: {
          items: { type: 'array', items: ref('Lead') },
          total: { type: 'integer', description: 'Скільки заявок під фільтром' },
          page: { type: 'integer' }, pageSize: { type: 'integer' },
          counts: { type: 'object', description: 'Скільки заявок у кожному статусі (з урахуванням фільтра типу)', properties: { new: { type: 'integer' }, in_progress: { type: 'integer' }, done: { type: 'integer' } } }
        }
      },
      LeadStatusUpdate: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['new', 'in_progress', 'done'] } } },
      RegistrationList: {
        type: 'object',
        properties: {
          event: { type: 'object', properties: { slug: { type: 'string' }, title: { type: 'string' }, startsAt: { type: 'string', format: 'date-time' }, capacity: { type: 'integer' }, seatsLeft: { type: 'integer' } } },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'integer' }, name: { type: 'string' }, age: { type: 'integer' }, who: { type: 'string', enum: ['student', 'parent'] }, contact: { type: 'string' }, createdAt: { type: 'string', format: 'date-time' } }
            }
          }
        }
      }
    }
  }
} as const;
