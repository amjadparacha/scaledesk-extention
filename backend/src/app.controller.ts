import { Controller, Get, Header, NotFoundException, UseGuards } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppConfig } from './config';
import { CurrentAgent, JwtAuthGuard } from './auth/jwt-auth.guard';
import { Agent } from './auth/verify-token';

@Controller()
export class AppController {
  private page?: string;

  constructor(private readonly config: AppConfig) {}

  /** The Vue build's index.html, with the Chatwoot origin it may talk to filled in. */
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  index(): string {
    if (!this.page) {
      try {
        const html = readFileSync(join(__dirname, '..', 'public', 'index.html'), 'utf8');
        this.page = html.replaceAll('__CHATWOOT_ORIGIN__', this.config.chatwootOrigin);
      } catch {
        throw new NotFoundException('Frontend build not found. Build the frontend first.');
      }
    }
    return this.page;
  }

  /** The logged-in Chatwoot agent, as verified from the token. */
  @Get('api/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentAgent() agent: Agent): Agent {
    return agent;
  }
}
