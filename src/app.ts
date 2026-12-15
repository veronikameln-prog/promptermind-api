/* Збирає Express-застосунок із залежностей. Окремо від server.ts, щоб тести могли
   створити застосунок зі своєю базою й «годинником», не запускаючи справжній сервер. */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import type { PrismaClient } from '@prisma/client';
import { apiRouter } from './routes.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { silentNotifier, type Notifier } from './notify/notifier.js';
import { adminRouter } from './admin-routes.js';
import { createAdminAuth } from './auth/admin-auth.js';
import { HttpError } from './http-error.js';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './docs/openapi.js';

export interface AppOptions {
  prisma: PrismaClient;
  corsOrigins: string[];
  trustProxy?: number;
  now?: () => Date;
  /** Скільки заявок/реєстрацій дозволено з однієї IP за 15 хвилин */
  writeLimit?: number;
  /** Скільки розрахунків /api/quote дозволено з однієї IP за хвилину */
  quoteLimit?: number;
  logging?: boolean;
  notifier?: Notifier;
  /** Адмінка: пароль і секрет підпису токенів. Без них /api/admin вимкнено. */
  admin?: { password: string; secret: string };
  /** Скільки невдалих спроб входу в адмінку дозволено з однієї IP за 15 хвилин */
  loginLimit?: number;
  /** Демо-вхід в адмінку без пароля (лише перегляд, дані знеособлено). За замовчуванням увімкнено, якщо адмінка налаштована. */
  adminDemo?: boolean;
}

export function createApp({ prisma, corsOrigins, trustProxy = 0, now = () => new Date(), writeLimit = 10, quoteLimit = 60, logging = true, notifier = silentNotifier, admin, loginLimit = 5, adminDemo = true }: AppOptions) {
  const app = express();

  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');

  if (logging) app.use(pinoHttp({ redact: ['req.headers.cookie', 'req.headers.authorization'] }));
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));
  app.use(express.json({ limit: '20kb' }));

  // Документація: опис API у JSON і інтерактивна сторінка Swagger UI. Корінь сервера веде на неї.
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openapi);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, {
    customSiteTitle: 'PrompterMind API — документація',
    customCss: '.swagger-ui .topbar { display: none }',
    swaggerOptions: { persistAuthorization: false, tryItOutEnabled: false, displayRequestDuration: true, docExpansion: 'list' }
  }));
  app.get('/', (_req, res) => {
    res.redirect('/api/docs/');
  });

  const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: writeLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Забагато спроб. Спробуй за кілька хвилин.' } }
  });

  // Розрахунок щоразу читає промокод із бази: без ліміту масові запити витрачають квоту Neon.
  // Сайт рахує ціну в браузері й сюди не звертається, тож ліміт зачіпає лише прямі виклики API.
  app.use('/api/quote', rateLimit({
    windowMs: 60 * 1000,
    limit: quoteLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Забагато запитів. Спробуй за хвилину.' } }
  }));

  if (admin) {
    const loginLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: loginLimit,
      skipSuccessfulRequests: true, // рахуємо лише невдалі спроби — проти підбору пароля
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Забагато невдалих спроб входу. Спробуй через 15 хвилин.' } }
    });
    // Демо-вхід завжди успішний, тож рахуємо всі запити: не більше 30 демо-токенів з однієї IP за 15 хвилин
    const demoLimiter = adminDemo
      ? rateLimit({
          windowMs: 15 * 60 * 1000,
          limit: 30,
          standardHeaders: 'draft-8',
          legacyHeaders: false,
          message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Забагато спроб. Спробуй за кілька хвилин.' } }
        })
      : undefined;
    app.use('/api/admin', adminRouter({ prisma, auth: createAdminAuth({ ...admin, now }), loginLimiter, demoLimiter }));
  } else {
    app.use('/api/admin', (_req, _res, next) => next(new HttpError(503, 'ADMIN_DISABLED', 'Адмінку не налаштовано на сервері.')));
  }

  app.use('/api', apiRouter({ prisma, now, writeLimiter, notifier }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
