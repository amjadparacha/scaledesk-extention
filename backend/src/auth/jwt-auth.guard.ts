import { CanActivate, Logger, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../config';
import { Agent, verifyToken } from './verify-token';

export type AuthedRequest = Request & { agent: Agent };

/** Authenticates every request from the signed Chatwoot token; the agent never comes from the request body. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';

    const agent = token ? verifyToken(token, {
          key: this.config.signingKey,
          issuer: this.config.chatwootIssuer,
          onReject: (reason) => this.logger.warn(`Token rejected: ${reason}`), // reason only, never the token
        }) : null;
    if (!token) this.logger.warn('Request without a bearer token');
    if (!agent) throw new UnauthorizedException('Invalid or expired token');

    request.agent = agent;
    return true;
  }
}

/** Injects the verified agent into a controller method. */
export const CurrentAgent = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Agent => context.switchToHttp().getRequest<AuthedRequest>().agent,
);
