/* Події з обмеженою кількістю місць. */

import { Prisma, type PrismaClient } from '@prisma/client';
import { conflict, notFound } from '../http-error.js';
import type { RegistrationInput } from '../schemas/registration.js';

const WHO = { student: 'STUDENT', parent: 'PARENT' } as const;

export async function getEvent(prisma: PrismaClient, slug: string, now: Date) {
  const event = await prisma.event.findUnique({
    where: { slug },
    include: { _count: { select: { registrations: true } } }
  });
  if (!event) throw notFound('Такої події немає.');

  const seatsLeft = Math.max(0, event.capacity - event._count.registrations);
  return {
    slug: event.slug,
    title: event.title,
    city: event.city,
    address: event.address,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    capacity: event.capacity,
    seatsLeft,
    registrationOpen: seatsLeft > 0 && now < event.startsAt
  };
}

/** Реєстрація з гарантією ліміту: рядок події блокується (SELECT … FOR UPDATE), тож дві одночасні
 *  реєстрації на останнє місце не можуть пройти обидві. */
export async function register(prisma: PrismaClient, slug: string, input: RegistrationInput, now: Date) {
  try {
    return await prisma.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ id: number; title: string; capacity: number; startsAt: Date }[]>`
        SELECT id, title, capacity, "startsAt" FROM "Event" WHERE slug = ${slug} FOR UPDATE`;
      if (!event) throw notFound('Такої події немає.');
      if (now >= event.startsAt) throw conflict('REGISTRATION_CLOSED', 'Реєстрацію закрито — подія вже почалася або відбулася.');

      const taken = await tx.registration.count({ where: { eventId: event.id } });
      if (taken >= event.capacity) throw conflict('EVENT_FULL', 'На жаль, вільних місць уже немає.');

      const registration = await tx.registration.create({
        data: { eventId: event.id, name: input.name, age: input.age, who: WHO[input.who], contact: input.contact }
      });
      return { registration, event: { title: event.title, capacity: event.capacity }, seatsLeft: event.capacity - taken - 1 };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('ALREADY_REGISTERED', 'З цим контактом уже є реєстрація на подію.');
    }
    throw error;
  }
}
