import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AgentsService } from '../agents/agents.service';
import { Agent } from '../auth/verify-token';
import { HolidayDto, HolidayInput, toHolidayDto } from './holiday.types';
import { parseDay } from './holiday-input';
import { HolidaysRepository } from './holidays.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rules: holidays belong to the account; every agent of the account sees them and any agent can
 * create, change or delete them. A holiday cannot start in the past; when editing, only a changed
 * start date is checked. The form is the strict gate (it uses the agent's local today), the server
 * allows one day of difference so time zones never reject a valid date.
 */
@Injectable()
export class HolidaysService {
  constructor(
    private readonly repository: HolidaysRepository,
    private readonly agents: AgentsService,
  ) {}

  async list(agent: Agent, from: string, to: string): Promise<HolidayDto[]> {
    return (await this.repository.findInRange(agent.accountId, from, to)).map(toHolidayDto);
  }

  async create(agent: Agent, input: HolidayInput): Promise<HolidayDto> {
    this.requireStartNotInPast(input.startDate);
    const agents = await this.holidayAgents(agent, input);
    return toHolidayDto(await this.repository.insert(agent.accountId, agent.id, agent.name, { ...input, agents }));
  }

  async update(agent: Agent, id: string, input: HolidayInput): Promise<HolidayDto> {
    this.requireUuid(id);
    const existing = await this.repository.findInAccount(agent.accountId, id);
    if (!existing) throw new NotFoundException('Holiday not found');
    if (input.startDate !== existing.startDate) this.requireStartNotInPast(input.startDate);
    const agents = await this.holidayAgents(agent, input);
    const updated = await this.repository.update(agent.accountId, id, { ...input, agents });
    if (!updated) throw new NotFoundException('Holiday not found'); // deleted in the meantime
    return toHolidayDto({ ...updated, createdBy: existing.createdBy, createdByName: existing.createdByName, createdAt: existing.createdAt });
  }

  async remove(agent: Agent, id: string): Promise<void> {
    this.requireUuid(id);
    if (!(await this.repository.delete(agent.accountId, id))) throw new NotFoundException('Holiday not found');
  }

  private async holidayAgents(agent: Agent, input: HolidayInput) {
    const found = await this.agents.resolve(agent.accountId, input.agentIds);
    return found.map((a) => ({ agentId: a.id, agentName: a.name }));
  }

  private requireStartNotInPast(startDate: string): void {
    const start = parseDay(startDate) ?? 0;
    const todayUtc = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    if (start < todayUtc - DAY_MS) throw new BadRequestException(['Start date cannot be earlier than today']);
  }

  private requireUuid(id: string): void {
    if (!UUID.test(id)) throw new NotFoundException('Holiday not found');
  }
}
