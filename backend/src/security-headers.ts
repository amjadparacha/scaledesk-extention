import type { NextFunction, Request, Response } from 'express';

/**
 * Only the Chatwoot origin may embed this app (frame-ancestors), and the app itself
 * may only load its own scripts and call its own API.
 */
export function securityHeaders(chatwootOrigin: string) {
  const csp = [
    "default-src 'self'",
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${chatwootOrigin}`,
  ].join('; ');

  return (request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Content-Security-Policy', csp);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.path.startsWith('/api/')) response.setHeader('Cache-Control', 'no-store');
    next();
  };
}
