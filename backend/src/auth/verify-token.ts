import { createHmac, timingSafeEqual } from 'node:crypto';

export const TOKEN_AUDIENCE = 'scaledesk-calendar';

export interface Agent {
  id: number;
  name: string;
  email: string;
  role: string;
  accountId: number;
}

const decodePart = (part: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/**
 * Verifies a token issued by Chatwoot's Calendar::SessionTokenService.
 * HS256 only (the algorithm is pinned), then issuer, audience and expiry.
 * Returns the agent described by the token, or null if anything is wrong.
 */
export function verifyToken(
  token: string,
  options: { key: string; issuer: string; nowSeconds?: number; onReject?: (reason: string) => void },
): Agent | null {
  const reject = (reason: string): null => {
    options.onReject?.(reason);
    return null;
  };
  const parts = token.split('.');
  if (parts.length !== 3) return reject('token is not a three-part JWT');

  try {
    if (decodePart(parts[0]).alg !== 'HS256') return reject('algorithm is not HS256');

    const expected = createHmac('sha256', options.key).update(`${parts[0]}.${parts[1]}`).digest();
    const given = Buffer.from(parts[2], 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return reject('signature mismatch: CALENDAR_SIGNING_KEY differs from the key Chatwoot signs with');
    }

    const claims = decodePart(parts[1]);
    const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
    const id = Number(claims.sub);
    const accountId = Number(claims.account_id);

    const trim = (value: unknown) => String(value ?? '').replace(/\/+$/, '');
    if (trim(claims.iss) !== trim(options.issuer)) {
      return reject(`issuer mismatch: token has "${String(claims.iss)}", CHATWOOT_ISSUER is "${options.issuer}"`);
    }
    if (claims.aud !== TOKEN_AUDIENCE) return reject(`unexpected audience "${String(claims.aud)}"`);
    if (typeof claims.exp !== 'number' || claims.exp <= now) {
      return reject(`token expired or has no exp (exp=${String(claims.exp)}, server time=${now}); check the container clock`);
    }
    if (!Number.isInteger(id) || !Number.isInteger(accountId)) return reject('sub or account_id is not an integer');
    if (typeof claims.name !== 'string' || !claims.name) return reject('name claim is missing');

    return {
      id,
      name: claims.name,
      email: typeof claims.email === 'string' ? claims.email : '',
      role: typeof claims.role === 'string' ? claims.role : 'agent',
      accountId,
    };
  } catch {
    return reject('token could not be decoded');
  }
}
