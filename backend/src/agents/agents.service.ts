import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AgentRef, ChatwootClient } from '../tickets/chatwoot.client';

/** Agents of the signed-in agent's account, read from Chatwoot on the server. */
@Injectable()
export class AgentsService {
  constructor(private readonly chatwoot: ChatwootClient) {}

  async list(accountId: number): Promise<AgentRef[]> {
    const agents = await this.chatwoot.accountAgents(accountId);
    if (!agents) throw new ServiceUnavailableException('The agent list is unavailable right now');
    return agents;
  }

  /**
   * Turns agent ids from the browser into agents of this account (names come from Chatwoot, not the browser).
   * Any id that is not an agent of the account is a 400.
   */
  async resolve(accountId: number, ids: number[], notAllowed?: { id: number; message: string }): Promise<AgentRef[]> {
    const unique = [...new Set(ids)];
    if (notAllowed && unique.includes(notAllowed.id)) throw new BadRequestException([notAllowed.message]);
    if (!unique.length) return [];
    const byId = new Map((await this.list(accountId)).map((a) => [a.id, a]));
    const found = unique.map((id) => byId.get(id));
    if (found.some((a) => !a)) throw new BadRequestException(['One of the selected agents was not found']);
    return found as AgentRef[];
  }
}
