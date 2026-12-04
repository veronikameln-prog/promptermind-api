/* Єдиний формат помилок API:
   { "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "email": "…" } } }
   Фронтенд показує fields біля відповідних полів форми, а message — загальним текстом. */

import type { ErrorRequestHandler, RequestHandler } from 'express';
import { z, ZodError } from 'zod';
import { HttpError } from '../http-error.js';

// Запасні повідомлення Zod українською: якщо в схемі не задано власний текст,
// користувач однаково не побачить англійського «Too small: expected number…»
z.config(z.locales.uk());

const ROOT_MESSAGE = 'Тіло запиту має бути JSON-об’єктом.';

export function zodToFields(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    // Помилка всього тіла (масив, рядок, порожній запит без Content-Type) — людський текст замість технічного
    const message = key === '_' && issue.code === 'invalid_type' ? ROOT_MESSAGE : issue.message;
    fields[key] ??= message; // перша помилка поля — найважливіша
  }
  return fields;
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'NOT_FOUND', 'Такого маршруту немає.'));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Перевір поля форми.', fields: zodToFields(err) } });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.fields && { fields: err.fields }) } });
    return;
  }
  // Невалідний JSON у тілі запиту (express.json кидає SyntaxError зі status 400)
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Тіло запиту має бути коректним JSON.' } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Запит завеликий.' } });
    return;
  }

  req.log?.error({ err }, 'Непередбачена помилка');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Щось пішло не так. Спробуй пізніше.' } });
};
