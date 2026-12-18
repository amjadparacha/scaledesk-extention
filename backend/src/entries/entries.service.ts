import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AgentsService } from '../agents/agents.service';
import { Agent } from '../auth/verify-token';
import { EntriesRepository } from './entries.repository';
import { EntryDto, EntryInput, EntryUpdate, toDto } from './entry.types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The form is the strict gate (a start earlier than now is not offered). The server only blocks
// clearly past starts, so a few minutes of clock difference never rejects a valid booking.
const START_GRACE_MS = 5 * 60 * 1000;

const minuteOf = (iso: string) => Math.floor(Date.parse(iso) / 60_000);

/**
 * Rules: every agent in the account can see every booking (invited agents included) of that account,
 * but only the agent who created a booking can change or delete it (admins included).
 * A booking cannot start in the past; when editing, only a changed start is checked.
 * Invited agents are checked against the account's agents in Chatwoot.
 */
@Injectable()
export class EntriesService {
  constructor(
    private readonly repository: EntriesRepository,
    private readonly agents: AgentsService,
  ) {}

  async list(agent: Agent, from: number, to: number): Promise<EntryDto[]> {
    return (await this.repository.findInRange(agent.accountId, from, to)).map(toDto);
  }

  async create(agent: Agent, input: EntryInput): Promise<EntryDto> {
    this.requireStartNotInPast(input.startsAt);
    const attendees = await this.inviteable(agent, input.attendeeIds);
    // agent and account always come from the verified token, never from the request
    const { attendeeIds: _ids, ...booking } = input;
    const entry = await this.repository.insert({ ...booking, accountId: agent.accountId, agentId: agent.id, agentName: agent.name, attendees });
    return toDto(entry);
  }

  async update(agent: Agent, id: string, input: EntryUpdate): Promise<EntryDto> {
    this.requireUuid(id);
    const existing = await this.repository.findInAccount(agent.accountId, id);
    if (!existing) throw new NotFoundException('Task not found');
    if (existing.agentId !== agent.id) throw new ForbiddenException('Only the agent who created this task can change it');
    // A past task can still get a new description; only a moved start must not be in the past.
    // Compared by the minute, because the form works in whole minutes.
    if (minuteOf(input.startsAt) !== minuteOf(existing.startsAt)) this.requireStartNotInPast(input.startsAt);

    const { attendeeIds, ...changes } = input;
    const attendees = attendeeIds ? await this.inviteable(agent, attendeeIds) : undefined;
    const updated = await this.repository.updateOwned(agent.accountId, agent.id, id, changes, attendees);
    if (!updated) throw new NotFoundException('Task not found'); // deleted in the meantime
    return toDto(updated);
  }

  async remove(agent: Agent, id: string): Promise<void> {
    this.requireUuid(id);
    if (await this.repository.deleteOwned(agent.accountId, agent.id, id)) return;
    const existing = await this.repository.findInAccount(agent.accountId, id);
    throw existing
      ? new ForbiddenException('Only the agent who created this task can change it')
      : new NotFoundException('Task not found');
  }

  /** Invited agents must be agents of the caller's account (checked against Chatwoot) and not the caller. */
  private async inviteable(agent: Agent, ids: number[]) {
    const found = await this.agents.resolve(agent.accountId, ids, { id: agent.id, message: 'You cannot invite yourself' });
    return found.map((a) => ({ agentId: a.id, agentName: a.name }));
  }

  private requireStartNotInPast(startsAt: string): void {
    if (Date.parse(startsAt) < Date.now() - START_GRACE_MS) {
      throw new BadRequestException(['Start time cannot be earlier than the current time']);
    }
  }

  private requireUuid(id: string): void {
    if (!UUID.test(id)) throw new NotFoundException('Task not found');
  }
}
