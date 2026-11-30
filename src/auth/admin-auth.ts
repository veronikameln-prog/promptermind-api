/* Вхід в адмінку: один адміністратор, пароль — у змінній середовища ADMIN_PASSWORD.
   Після входу сервер видає токен «payload.підпис» (HMAC-SHA256 секретом ADMIN_TOKEN_SECRET),
   який браузер надсилає в заголовку Authorization: Bearer <токен>.
   Без бази сесій: перевірити токен = перерахувати підпис і глянути на термін дії.

   Чому не cookie: сайт (github.io) і API (onrender.com) — різні домени, а браузери
   дедалі частіше блокують сторонні cookie. Токен у заголовку працює всюди. */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.js';

export interface AdminAuthOptions {
  password: string;
  secret: string;
  /** Скільки живе токен; за замовчуванням 8 годин — робочий день */
  ttlMs?: number;
  now?: () => Date;
}

export interface AdminAuth {
  checkPassword(candidate: string): boolean;
  issueToken(): { token: string; expiresAt: Date };
  verifyToken(token: string): boolean;
  /** Middleware: пропускає далі лише з дійсним токеном */
  requireAdmin: RequestHandler;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** Порівняння за сталий час: час відповіді не підказує, скільки символів збіглося */
const sameBytes = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export const unauthorized = (message = 'Потрібно увійти в адмінку.') => new HttpError(401, 'UNAUTHORIZED', message);

export function createAdminAuth({ password, secret, ttlMs = 8 * 60 * 60 * 1000, now = () => new Date() }: AdminAuthOptions): AdminAuth {
  const passwordHash = sha256(password);
  const sign = (payload: string) => createHmac('sha256', secret).update(payload).digest('base64url');

  function verifyToken(token: string): boolean {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra !== undefined) return false;
    if (!sameBytes(Buffer.from(signature), Buffer.from(sign(payload)))) return false;
    try {
      const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      return sub === 'admin' && typeof exp === 'number' && exp > now().getTime();
    } catch {
      return false;
    }
  }

  return {
    checkPassword: (candidate) => sameBytes(sha256(candidate), passwordHash),

    issueToken() {
      const expiresAt = new Date(now().getTime() + ttlMs);
      const payload = Buffer.from(JSON.stringify({ sub: 'admin', exp: expiresAt.getTime() })).toString('base64url');
      return { token: `${payload}.${sign(payload)}`, expiresAt };
    },

    verifyToken,

    requireAdmin(req, _res, next) {
      const [scheme, token] = (req.headers.authorization ?? '').split(' ');
      if (scheme !== 'Bearer' || !token) return next(unauthorized());
      if (!verifyToken(token)) return next(unauthorized('Сесія завершилась — увійди ще раз.'));
      next();
    }
  };
}
