import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentAgent, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Agent } from '../auth/verify-token';
import { AgentsService } from './agents.service';
import { AgentRef } from '../tickets/chatwoot.client';

@Controller('api/agents')
@UseGuards(JwtAuthGuard)
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  /** id and name of every agent in the caller's account (the account comes from the verified token). */
  @Get()
  list(@CurrentAgent() agent: Agent): Promise<AgentRef[]> {
    return this.agents.list(agent.accountId);
  }
}
