import { z } from 'zod';
import { ageField, consentField, contactField, honeypotField, nameField, whoField } from './fields.js';

/** Реєстрація на інтенсив: хто йде (ім'я й вік учасника), хто заповнює, як зв'язатися */
export const RegistrationInput = z.object({
  name: nameField,
  age: ageField,
  who: whoField,
  contact: contactField,
  consent: consentField('Потрібна згода на обробку контактних даних.'),
  website: honeypotField
});

export type RegistrationInput = z.infer<typeof RegistrationInput>;
