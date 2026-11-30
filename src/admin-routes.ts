/* Маршрути адмінки: /api/admin/…
   login відкритий (але з жорстким лімітом спроб), усе інше — лише з дійсним токеном.
   demo-login (якщо увімкнено) видає токен «лише перегляд»: дані знеособлено, зміни заборонено. */

import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { AdminAuth } from './auth/admin-auth.js';
import { unauthorized } from './auth/admin-auth.js';
import { HttpError } from './http-error.js';
import { IdParam, LeadsQuery, LeadStatusUpdate, LoginInput } from './schemas/admin.js';
import { deleteRegistration, listLeads, listRegistrations, updateLeadStatus } from './services/admin.js';
import { maskLead, maskRegistration } from './services/demo-mask.js';

export interface AdminRouteDeps {
  prisma: PrismaClient;
  auth: AdminAuth;
  /** Обмеження спроб входу з однієї IP */
  loginLimiter: RequestHandler;
  /** Демо-вхід без пароля; undefined — вимкнено */
  demoLimiter?: RequestHandler;
}

export function adminRouter({ prisma, auth, loginLimiter, demoLimiter }: AdminRouteDeps): Router {
  const router = Router();

  router.post('/login', loginLimiter, (req, res) => {
    const { password } = LoginInput.parse(req.body);
    if (!auth.checkPassword(password)) throw unauthorized('Неправильний пароль.');
    res.json(auth.issueToken('admin'));
  });

  if (demoLimiter) {
    router.post('/demo-login', demoLimiter, (_req, res) => {
      res.json(auth.issueToken('demo'));
    });
  } else {
    router.post('/demo-login', () => {
      throw new HttpError(403, 'DEMO_DISABLED', 'Демо-вхід вимкнено на сервері.');
    });
  }

  router.use(auth.requireAdmin);
  // Відповіді з персональними даними не кешуємо ніде
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const isDemo = (locals: Record<string, unknown>) => locals.adminRole === 'demo';

  router.get('/leads', async (req, res) => {
    const page = await listLeads(prisma, LeadsQuery.parse(req.query));
    res.json(isDemo(res.locals) ? { ...page, items: page.items.map(maskLead) } : page);
  });

  router.patch('/leads/:id', auth.forbidDemo, async (req, res) => {
    const { status } = LeadStatusUpdate.parse(req.body);
    res.json(await updateLeadStatus(prisma, IdParam.parse(req.params.id), status));
  });

  router.get('/events/:slug/registrations', async (req, res) => {
    const data = await listRegistrations(prisma, String(req.params.slug));
    res.json(isDemo(res.locals) ? { ...data, items: data.items.map(maskRegistration) } : data);
  });

  router.delete('/registrations/:id', auth.forbidDemo, async (req, res) => {
    await deleteRegistration(prisma, IdParam.parse(req.params.id));
    res.status(204).end();
  });

  return router;
}
