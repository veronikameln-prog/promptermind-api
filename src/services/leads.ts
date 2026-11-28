/* Збереження заявок. Якщо до заявки на пробний урок додано план із калькулятора,
   сума перераховується на сервері — у базу потрапляє лише довірений розрахунок. */

import { LeadTopic, LeadType, Prisma, type PrismaClient } from '@prisma/client';
import type { LeadInput } from '../schemas/lead.js';
import { quote } from './quote.js';

const TOPIC = { trial: LeadTopic.TRIAL, module: LeadTopic.MODULE, price: LeadTopic.PRICE, other: LeadTopic.OTHER } as const;
const WHO = { student: 'STUDENT', parent: 'PARENT' } as const;

export async function createLead(prisma: PrismaClient, input: LeadInput, now: Date) {
  if (input.type === 'question') {
    const lead = await prisma.lead.create({
      data: {
        type: LeadType.QUESTION,
        name: input.name,
        email: input.email,
        phone: input.phone,
        topic: TOPIC[input.topic],
        message: input.message
      }
    });
    return { id: lead.id, quote: null };
  }

  const plan = input.plan ? await quote(prisma, input.plan, now) : null;
  const lead = await prisma.lead.create({
    data: {
      type: LeadType.TRIAL,
      name: input.name,
      who: WHO[input.who],
      age: input.age,
      contact: input.contact,
      module: input.module,
      quote: plan ? (plan as unknown as Prisma.InputJsonValue) : Prisma.DbNull
    }
  });
  return { id: lead.id, quote: plan };
}
