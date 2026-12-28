import { timingSafeEqual } from 'node:crypto';

export function isAuthorizedCronRequest(request, secret = process.env.CRON_SECRET) {
  if (!secret) return false;
  const authorization = request.get?.('authorization') || request.headers?.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) return false;

  const expected = Buffer.from(secret, 'utf8');
  const supplied = Buffer.from(match[1].trim(), 'utf8');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
