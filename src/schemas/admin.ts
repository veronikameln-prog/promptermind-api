import { z } from 'zod';

export const LoginInput = z.object({
  password: z.string({ error: 'Введи пароль.' }).min(1, 'Введи пароль.').max(200)
});

export const LEAD_STATUSES = ['new', 'in_progress', 'done'] as const;
export type LeadStatusKey = (typeof LEAD_STATUSES)[number];

/** Фільтри й сторінки списку заявок: ?status=new&type=trial&page=2 */
export const LeadsQuery = z.object({
  status: z.enum(LEAD_STATUSES, { error: 'Невідомий статус.' }).optional(),
  type: z.enum(['question', 'trial'], { error: 'Невідомий тип заявки.' }).optional(),
  page: z.coerce.number({ error: 'Номер сторінки має бути числом.' }).int('Номер сторінки має бути цілим числом.').min(1, 'Номер сторінки — від 1.').default(1),
  pageSize: z.coerce.number({ error: 'Розмір сторінки має бути числом.' }).int('Розмір сторінки має бути цілим числом.').min(1, 'Розмір сторінки — від 1 до 100.').max(100, 'Розмір сторінки — від 1 до 100.').default(20)
});

export const LeadStatusUpdate = z.object({
  status: z.enum(LEAD_STATUSES, { error: 'Статус має бути new, in_progress або done.' })
});

/** id у шляху: /leads/42 */
export const IdParam = z.coerce.number({ error: 'Невірний id.' }).int('Невірний id.').positive('Невірний id.');
