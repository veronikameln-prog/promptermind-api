# PrompterMind API

REST API для лендингу [PrompterMind](https://veronikameln-prog.github.io/promptermind-new/) ([код фронтенду](https://github.com/veronikameln-prog/promptermind-new)): заявки з форм сайту, розрахунок вартості навчання з промокодами, реєстрація на інтенсив з обмеженою кількістю місць і миттєві сповіщення про нові заявки в Telegram.

> *EN: REST API for the PrompterMind landing page. Node.js + TypeScript + Express 5, PostgreSQL via Prisma, Zod validation with Ukrainian error messages, server-side pricing and promo codes, race-safe event registration, Telegram notifications, token-protected admin, OpenAPI docs, integration tests against a real database.*

**📖 Інтерактивна документація (Swagger UI):** [promptermind-api.onrender.com/api/docs](https://promptermind-api.onrender.com/api/docs) — усі запити з прикладами, кнопка «Try it out» надсилає справжній запит. Опис у форматі OpenAPI 3.1: [`/api/openapi.json`](https://promptermind-api.onrender.com/api/openapi.json).

**Стек:** Node.js · TypeScript · Express 5 · PostgreSQL · Prisma · Zod · OpenAPI / Swagger UI · node:test + Supertest · Docker Compose · Helmet · express-rate-limit · Pino

**Як я працювала з AI.** Значну частину коду написано разом із Claude Code: такі коміти мають підпис `Co-Authored-By: Claude`. Ідея, вимоги, рішення про поведінку API та приймання результату — мої.

## Що вміє

| Метод | Шлях | Що робить |
|---|---|---|
| `GET` | `/api/health` | Сервер і база працюють |
| `POST` | `/api/quote` | Розрахунок плану: модулі, темп, учні, опції, промокод |
| `POST` | `/api/leads` | Заявка: питання з форми «Контакти» (`type: "question"`) або запис на пробний урок (`type: "trial"`) |
| `GET` | `/api/events/:slug` | Подія, вільні місця, чи відкрита реєстрація |
| `POST` | `/api/events/:slug/registrations` | Реєстрація на подію |

**Адмінка** (сторінка [`admin.html`](https://veronikameln-prog.github.io/promptermind-new/admin.html) на сайті). Усі маршрути, крім входу, приймають лише `Authorization: Bearer <токен>`.

| Метод | Шлях | Що робить |
|---|---|---|
| `POST` | `/api/admin/login` | Вхід за паролем → токен на 8 годин |
| `GET` | `/api/admin/leads?status=&type=&page=` | Заявки (нові зверху), фільтри, сторінки, лічильники за статусами |
| `PATCH` | `/api/admin/leads/:id` | Статус заявки: `new` → `in_progress` → `done` |
| `GET` | `/api/admin/events/:slug/registrations` | Реєстрації на подію й вільні місця |
| `DELETE` | `/api/admin/registrations/:id` | Видалити реєстрацію (місце звільняється) |

<details>
<summary>Приклад: розрахунок із промокодом</summary>

```http
POST /api/quote
Content-Type: application/json

{ "modules": ["start", "bots"], "lessonsPerWeek": 3, "students": 2, "extras": ["mentor"], "promoCode": "DUO20" }
```

```json
{
  "weeks": 10,
  "subtotal": 8560,
  "familyDiscount": 856,
  "promo": { "code": "DUO20", "applied": true, "amount": 1541, "reason": "", "description": "−20 % при виборі від 2 модулів" },
  "total": 6163,
  "currency": "UAH"
}
```
</details>

<details>
<summary>Приклад: помилки валідації</summary>

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Перевір поля форми.",
    "fields": {
      "name": "Ім'я має містити щонайменше 2 літери.",
      "contact": "Нікнейм: @ і 5–32 латинські літери, цифри або _."
    }
  }
}
```
Усі помилки мають однаковий формат: `code` для коду програми, `message` і `fields` — для показу користувачу.
</details>

## Рішення, які варто знати

- **Ціні з браузера не довіряємо.** Промокоди зберігаються в базі й перевіряються лише на сервері. Якщо до заявки додано план, сума перераховується заново, а поля на кшталт `total` від клієнта ігноруються.
- **Ліміт місць без «гонок».** Реєстрація блокує рядок події (`SELECT … FOR UPDATE`) у транзакції, тож дві одночасні реєстрації на останнє місце не пройдуть обидві. Це перевіряє окремий тест.
- **Один контакт — одна реєстрація.** Унікальний індекс `(eventId, contact)`; телефон і нікнейм нормалізуються (`067 111 22 33` = `+380671112233`).
- **Ті самі правила, що й на сайті.** Логіка цін і валідації перенесена з фронтенду в `src/domain/` як чисті функції — повідомлення про помилки збігаються з тими, що бачить користувач у формі.
- **Захист від спаму:** обмеження частоти записів з однієї IP, поле-пастка для ботів (`website`), CORS лише для адреси сайту, Helmet, ліміт розміру тіла запиту.
- **Сповіщення в Telegram не гальмують і не ламають заявку.** Повідомлення надсилається у фоні вже після збереження в базу; якщо Telegram недоступний, заявка все одно приймається, а збій пишеться в лог. Усе, що ввів користувач, екранується перед вставкою в HTML-розмітку повідомлення.
- **Адмінка без зайвих залежностей.** Пароль лише в змінній середовища; порівняння за сталий час (`timingSafeEqual`). Після входу — токен, підписаний HMAC-SHA256, з терміном дії, у заголовку `Authorization` (сторонні cookie між github.io і onrender.com браузери блокують). Невдалі спроби входу обмежені (5 за 15 хвилин з однієї IP), відповіді з персональними даними не кешуються (`Cache-Control: no-store`).
- **Застосунок збирається з залежностей** (`createApp({ prisma, now, notifier, … })`), тож у тестах можна підставити тестову базу, «перемотати годинник» і перехопити сповіщення замість справжнього Telegram, щоб перевірити закриття реєстрації після початку події.

## Структура
```
src/
  domain/      чиста логіка: каталог, ціни й промокоди, правила полів
  schemas/     Zod-схеми запитів (нормалізація + українські повідомлення)
  services/    робота з базою: розрахунок, заявки, події й реєстрації, дані адмінки
  notify/      сповіщення: клієнт Telegram Bot API і тексти повідомлень
  auth/        вхід в адмінку: пароль, підписані токени
  middleware/  єдиний формат помилок
  routes.ts    маршрути /api/*
  admin-routes.ts  маршрути /api/admin/*
  docs/        опис API (OpenAPI 3.1) для сторінки /api/docs
  app.ts       збирання Express-застосунку
  server.ts    запуск і коректна зупинка
  db/seed.ts   початкові дані (промокоди, інтенсив)
prisma/        схема бази й міграції
tests/         юніт-тести й інтеграційні тести API
scripts/       допоміжні команди для налаштування Telegram
```

## Запуск локально
Потрібні Node.js 22+ і Docker.
```bash
npm install
cp .env.example .env
npm run db:up        # PostgreSQL у Docker (порт 5433) + тестова база
npx prisma migrate deploy
npm run db:seed      # промокоди й інтенсив 21.03.2027
npm run dev          # http://localhost:3000/api/health
```

### Сповіщення в Telegram (необов'язково)
Без них сервер працює, просто нікому не пише.
1. У Telegram відкрий [@BotFather](https://t.me/BotFather) → `/newbot` → отримаєш токен. Встав його в `.env` як `TELEGRAM_BOT_TOKEN`.
2. Напиши своєму новому боту будь-яке повідомлення.
3. `npm run telegram:chat-id` — покаже id твого чату. Встав його як `TELEGRAM_CHAT_ID`.
4. `npm run telegram:test` — бот надішле пробне повідомлення.

Про кожну нову заявку чи реєстрацію бот пише ім'я, контакт, тему або план із сумою, а для інтенсиву — скільки місць уже зайнято.

## Тести
```bash
npm test             # 69 тестів: ціни, валідація, заявки, реєстрація, ліміти, CORS, сповіщення, адмінка, документація
```
Інтеграційні тести працюють зі справжньою PostgreSQL (окрема база `promptermind_test`), а не з моками.

## Деплой
- **Сервер:** [Render](https://render.com) (безкоштовний тариф), налаштування в [`render.yaml`](render.yaml). Кожен push у `main` розгортається автоматично; під час старту застосовуються нові міграції й додаються відсутні початкові дані (`npm run start:prod`).
- **База:** [Neon](https://neon.tech) — PostgreSQL у хмарі (безкоштовний тариф).
- **CI:** GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) на кожен push перевіряє типи, запускає всі тести на справжній PostgreSQL і збирає проєкт.
- Секрети (`DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_PASSWORD`) задаються лише в налаштуваннях Render, у репозиторії їх немає; `ADMIN_TOKEN_SECRET` Render генерує сам.

Безкоштовний сервер Render «засинає» після 15 хвилин без запитів, тож перший запит після паузи може тривати до хвилини.

## Що далі
- [x] Сповіщення про нові заявки в Telegram
- [x] Адмінка: список заявок і зміна статусу (з авторизацією)
- [x] Підключення форм сайту до API
- [x] Деплой (Render + Neon) і CI з тестами
- [x] Документація OpenAPI (Swagger UI) — тести стежать, щоб опис не розходився з кодом

## Автор
**Вероніка Мельничук** · [GitHub](https://github.com/veronikameln-prog)
