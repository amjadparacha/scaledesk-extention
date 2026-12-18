import { BadRequestException, Controller, Get, Param, UseGuards } from '@nestjs/common';
import { CurrentAgent, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Agent } from '../auth/verify-token';
import { normalizeTicketId } from '../entries/ticket-id';
import { ChatwootClient } from './chatwoot.client';

@Controller('api/tickets')
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(private readonly chatwoot: ChatwootClient) {}

  /** The ticket's email subject, or an empty string. The account always comes from the verified token. */
  @Get(':id/subject')
  async subject(@CurrentAgent() agent: Agent, @Param('id') id: string): Promise<{ subject: string }> {
    const ticketId = normalizeTicketId(id);
    if (ticketId === null) throw new BadRequestException(['Ticket ID must be a whole number']);
    return { subject: await this.chatwoot.conversationSubject(agent.accountId, Number(ticketId)) };
  }
}
