// Throwaway stand-in for the future Nest.js calendar service (no dependencies).
// It serves an empty calendar page and a verified /api/me endpoint, so the Chatwoot
// iframe integration can be tested end to end before the real app exists.
//
//   CALENDAR_SIGNING_KEY  key printed by:  rails runner 'puts Calendar::SessionTokenService.signing_key'
//   CHATWOOT_ORIGIN       e.g. https://chat.example.com  (the only page allowed to embed this app)
//   CHATWOOT_ISSUER       value of FRONTEND_URL in Chatwoot (token "iss")
//   PORT                  default 4001
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const { CALENDAR_SIGNING_KEY, CHATWOOT_ORIGIN, CHATWOOT_ISSUER, PORT = 4001 } = process.env;
if (!CALENDAR_SIGNING_KEY || !CHATWOOT_ORIGIN || !CHATWOOT_ISSUER) {
  console.error('Set CALENDAR_SIGNING_KEY, CHATWOOT_ORIGIN and CHATWOOT_ISSUER');
  process.exit(1);
}

const AUDIENCE = 'scaledesk-calendar';
const b64urlJson = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

// HS256 only (algorithm pinned), then issuer / audience / expiry. Returns claims or null.
function verifyToken(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    if (b64urlJson(parts[0]).alg !== 'HS256') return null;
    const expected = createHmac('sha256', CALENDAR_SIGNING_KEY).update(`${parts[0]}.${parts[1]}`).digest();
    const given = Buffer.from(parts[2], 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = b64urlJson(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== CHATWOOT_ISSUER || claims.aud !== AUDIENCE || !claims.sub || !(claims.exp > now)) return null;
    return claims;
  } catch {
    return null;
  }
}

const page = (await readFile(new URL('./public/index.html', import.meta.url), 'utf8')).replace(
  '__CHATWOOT_ORIGIN__',
  CHATWOOT_ORIGIN,
);

createServer((req, res) => {
  res.setHeader('Content-Security-Policy', `frame-ancestors ${CHATWOOT_ORIGIN}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (req.url === '/api/me') {
    const claims = verifyToken((req.headers.authorization || '').replace(/^Bearer /, ''));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    if (!claims) return res.writeHead(401).end(JSON.stringify({ error: 'invalid token' }));
    return res.end(JSON.stringify({
      id: claims.sub, name: claims.name, email: claims.email, role: claims.role, accountId: claims.account_id,
    }));
  }

  if (req.url === '/' || req.url.startsWith('/?')) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page);
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`calendar stub on :${PORT}`));
