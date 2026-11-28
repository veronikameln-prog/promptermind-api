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

export interface AppOptions {
  prisma: PrismaClient;
  corsOrigins: string[];
  trustProxy?: number;
  now?: () => Date;
  /** Скільки заявок/реєстрацій дозволено з однієї IP за 15 хвилин */
  writeLimit?: number;
  logging?: boolean;
  notifier?: Notifier;
}

export function createApp({ prisma, corsOrigins, trustProxy = 0, now = () => new Date(), writeLimit = 10, logging = true, notifier = silentNotifier }: AppOptions) {
  const app = express();

  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');

  if (logging) app.use(pinoHttp({ redact: ['req.headers.cookie', 'req.headers.authorization'] }));
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, methods: ['GET', 'POST'] }));
  app.use(express.json({ limit: '20kb' }));

  const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: writeLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Забагато спроб. Спробуй за кілька хвилин.' } }
  });

  app.use('/api', apiRouter({ prisma, now, writeLimiter, notifier }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
