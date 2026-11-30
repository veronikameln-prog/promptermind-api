/* Маршрути адмінки: /api/admin/…
   login відкритий (але з жорстким лімітом спроб), усе інше — лише з дійсним токеном. */

import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { AdminAuth } from './auth/admin-auth.js';
import { unauthorized } from './auth/admin-auth.js';
import { IdParam, LeadsQuery, LeadStatusUpdate, LoginInput } from './schemas/admin.js';
import { deleteRegistration, listLeads, listRegistrations, updateLeadStatus } from './services/admin.js';

export interface AdminRouteDeps {
  prisma: PrismaClient;
  auth: AdminAuth;
  /** Обмеження спроб входу з однієї IP */
  loginLimiter: RequestHandler;
}

export function adminRouter({ prisma, auth, loginLimiter }: AdminRouteDeps): Router {
  const router = Router();

  router.post('/login', loginLimiter, (req, res) => {
    const { password } = LoginInput.parse(req.body);
    if (!auth.checkPassword(password)) throw unauthorized('Неправильний пароль.');
    const { token, expiresAt } = auth.issueToken();
    res.json({ token, expiresAt });
  });

  router.use(auth.requireAdmin);
  // Відповіді з персональними даними не кешуємо ніде
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/leads', async (req, res) => {
    res.json(await listLeads(prisma, LeadsQuery.parse(req.query)));
  });

  router.patch('/leads/:id', async (req, res) => {
    const { status } = LeadStatusUpdate.parse(req.body);
    res.json(await updateLeadStatus(prisma, IdParam.parse(req.params.id), status));
  });

  router.get('/events/:slug/registrations', async (req, res) => {
    res.json(await listRegistrations(prisma, String(req.params.slug)));
  });

  router.delete('/registrations/:id', async (req, res) => {
    await deleteRegistration(prisma, IdParam.parse(req.params.id));
    res.status(204).end();
  });

  return router;
}
