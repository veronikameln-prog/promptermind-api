/* Дані для адмінки: заявки (список, фільтри, зміна статусу) і реєстрації на події.
   Назовні віддаємо значення в нижньому регістрі (new, trial, parent) — так само, як їх приймає публічне API. */

import type { Lead, LeadStatus, PrismaClient, Registration } from '@prisma/client';
import { notFound } from '../http-error.js';
import type { LeadStatusKey } from '../schemas/admin.js';

const toDb = (status: LeadStatusKey) => status.toUpperCase() as LeadStatus;
const lower = <T extends string | null>(value: T) => (value === null ? null : value.toLowerCase()) as T;

export function leadDto(lead: Lead) {
  return {
    id: lead.id,
    type: lower(lead.type),
    status: lower(lead.status),
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    topic: lower(lead.topic),
    message: lead.message,
    who: lower(lead.who),
    age: lead.age,
    contact: lead.contact,
    module: lead.module,
    quote: lead.quote,
    createdAt: lead.createdAt
  };
}

const registrationDto = (r: Registration) => ({
  id: r.id,
  name: r.name,
  age: r.age,
  who: lower(r.who),
  contact: r.contact,
  createdAt: r.createdAt
});

interface LeadsFilter {
  status?: LeadStatusKey;
  type?: 'question' | 'trial';
  page: number;
  pageSize: number;
}

/** Сторінка заявок (нові зверху) + лічильники за статусами для вкладок */
export async function listLeads(prisma: PrismaClient, { status, type, page, pageSize }: LeadsFilter) {
  const typeWhere = type ? { type: type.toUpperCase() as Lead['type'] } : {};
  const where = { ...typeWhere, ...(status && { status: toDb(status) }) };

  const [items, total, grouped] = await prisma.$transaction([
    prisma.lead.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ['status'], where: typeWhere, orderBy: { status: 'asc' }, _count: { _all: true } })
  ]);

  const counts = { new: 0, in_progress: 0, done: 0 };
  for (const row of grouped) {
    const count = row._count;
    counts[lower(row.status) as LeadStatusKey] = typeof count === 'object' && count ? (count._all ?? 0) : 0;
  }

  return { items: items.map(leadDto), total, page, pageSize, counts };
}

export async function updateLeadStatus(prisma: PrismaClient, id: number, status: LeadStatusKey) {
  const lead = await prisma.lead.update({ where: { id }, data: { status: toDb(status) } }).catch((error) => {
    if (error?.code === 'P2025') throw notFound('Заявку не знайдено.');
    throw error;
  });
  return leadDto(lead);
}

export async function listRegistrations(prisma: PrismaClient, slug: string) {
  const event = await prisma.event.findUnique({
    where: { slug },
    include: { registrations: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } }
  });
  if (!event) throw notFound('Подію не знайдено.');
  return {
    event: { slug: event.slug, title: event.title, startsAt: event.startsAt, capacity: event.capacity, seatsLeft: Math.max(0, event.capacity - event.registrations.length) },
    items: event.registrations.map(registrationDto)
  };
}

export async function deleteRegistration(prisma: PrismaClient, id: number) {
  await prisma.registration.delete({ where: { id } }).catch((error) => {
    if (error?.code === 'P2025') throw notFound('Реєстрацію не знайдено.');
    throw error;
  });
}
