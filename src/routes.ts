/* Маршрути API. Кожен обробник: перевірити вхід схемою → викликати сервіс → віддати JSON.
   Помилки (схеми, 404, 409) летять у middleware/errors.ts через next(error) — Express 5 робить це сам для async. */

import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { RequestHandler } from 'express';
import { QuoteInput } from './schemas/quote.js';
import { LeadInput } from './schemas/lead.js';
import { RegistrationInput } from './schemas/registration.js';
import { quote } from './services/quote.js';
import { createLead } from './services/leads.js';
import { getEvent, register } from './services/events.js';
import { notifyInBackground, type Notifier } from './notify/notifier.js';
import { leadMessage, registrationMessage } from './notify/messages.js';

export interface RouteDeps {
  prisma: PrismaClient;
  now: () => Date;
  /** Обмеження частоти для запитів, що щось записують (заявки, реєстрації) */
  writeLimiter: RequestHandler;
  /** Куди надсилати сповіщення про нові заявки й реєстрації */
  notifier: Notifier;
}

export function apiRouter({ prisma, now, writeLimiter, notifier }: RouteDeps): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', db: 'ok', time: now().toISOString() });
  });

  router.post('/quote', async (req, res) => {
    const input = QuoteInput.parse(req.body);
    res.json(await quote(prisma, input, now()));
  });

  router.post('/leads', writeLimiter, async (req, res) => {
    const input = LeadInput.parse(req.body);
    // Пастка для ботів заповнена — відповідаємо як зазвичай, але нічого не зберігаємо
    if (input.website) {
      res.status(201).json({ status: 'received', quote: null });
      return;
    }
    const { lead, quote: plan } = await createLead(prisma, input, now());
    notifyInBackground(notifier, leadMessage(lead, plan), req.log ?? console);
    res.status(201).json({ status: 'received', quote: plan });
  });

  router.get('/events/:slug', async (req, res) => {
    res.json(await getEvent(prisma, String(req.params.slug), now()));
  });

  router.post('/events/:slug/registrations', writeLimiter, async (req, res) => {
    const input = RegistrationInput.parse(req.body);
    if (input.website) {
      res.status(201).json({ status: 'registered' });
      return;
    }
    const { registration, event, seatsLeft } = await register(prisma, String(req.params.slug), input, now());
    notifyInBackground(notifier, registrationMessage(registration, event, seatsLeft), req.log ?? console);
    res.status(201).json({ status: 'registered', seatsLeft });
  });

  return router;
}
