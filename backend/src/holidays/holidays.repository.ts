import { Injectable } from '@nestjs/common';
import { DatabaseService, Runner } from '../database/database.service';
import { Attendee } from '../entries/entry.types';
import { Holiday } from './holiday.types';

// Fixed SQL text, values always passed as parameters. Dates are returned as YYYY-MM-DD text
// so no time zone ever shifts a holiday by a day.

const MAX_ROWS = 1000;

interface HolidayRow {
  id: string;
  account_id: number;
  name: string;
  start_date: string;
  end_date: string;
  created_by: number;
  created_by_name: string;
  created_at: Date;
  updated_at: Date;
}

interface HolidayAgentRow {
  holiday_id: string;
  agent_id: number;
  agent_name: string;
}

const AGENTS_OF = `SELECT holiday_id, agent_id, agent_name FROM calendar_holiday_agents
                    WHERE holiday_id = ANY($1::uuid[]) ORDER BY agent_name, agent_id`;

const toHoliday = (r: HolidayRow, agents: Attendee[]): Holiday => ({
  id: r.id,
  accountId: r.account_id,
  name: r.name,
  startDate: r.start_date,
  endDate: r.end_date,
  agents,
  createdBy: r.created_by,
  createdByName: r.created_by_name,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

function withAgents(rows: HolidayRow[], agentRows: HolidayAgentRow[]): Holiday[] {
  const byHoliday = new Map<string, Attendee[]>();
  for (const a of agentRows) {
    const list = byHoliday.get(a.holiday_id) ?? [];
    list.push({ agentId: a.agent_id, agentName: a.agent_name });
    byHoliday.set(a.holiday_id, list);
  }
  return rows.map((r) => toHoliday(r, byHoliday.get(r.id) ?? []));
}

async function saveAgents(run: Runner, holidayId: string, agents: Attendee[]): Promise<void> {
  await run('DELETE FROM calendar_holiday_agents WHERE holiday_id = $1', [holidayId]);
  await run(
    `INSERT INTO calendar_holiday_agents (holiday_id, agent_id, agent_name)
     SELECT $1, a.agent_id, a.agent_name FROM unnest($2::int[], $3::text[]) AS a(agent_id, agent_name)`,
    [holidayId, agents.map((a) => a.agentId), agents.map((a) => a.agentName)],
  );
}

export interface HolidayValues {
  name: string;
  startDate: string;
  endDate: string;
  agents: Attendee[];
}

@Injectable()
export class HolidaysRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Holidays of the account that overlap the days from..to (inclusive). */
  async findInRange(accountId: number, from: string, to: string): Promise<Holiday[]> {
    const rows = await this.db.query<HolidayRow>(
      `SELECT id, account_id, name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
                created_by, created_by_name, created_at, updated_at FROM calendar_holidays
        WHERE account_id = $1 AND start_date <= $3::date AND end_date >= $2::date
        ORDER BY start_date, id
        LIMIT $4`,
      [accountId, from, to, MAX_ROWS],
    );
    return this.attach(rows);
  }

  async findInAccount(accountId: number, id: string): Promise<Holiday | undefined> {
    const rows = await this.db.query<HolidayRow>(`SELECT id, account_id, name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
                created_by, created_by_name, created_at, updated_at FROM calendar_holidays WHERE id = $1 AND account_id = $2`, [id, accountId]);
    return (await this.attach(rows))[0];
  }

  async insert(accountId: number, createdBy: number, createdByName: string, v: HolidayValues): Promise<Holiday> {
    return this.db.transaction(async (run) => {
      const rows = await run<HolidayRow>(
        `INSERT INTO calendar_holidays (account_id, name, start_date, end_date, created_by, created_by_name)
         VALUES ($1, $2, $3::date, $4::date, $5, $6)
         RETURNING id, account_id, name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
                created_by, created_by_name, created_at, updated_at`,
        [accountId, v.name, v.startDate, v.endDate, createdBy, createdByName],
      );
      await saveAgents(run, rows[0].id, v.agents);
      return toHoliday(rows[0], v.agents);
    });
  }

  async update(accountId: number, id: string, v: HolidayValues): Promise<Holiday | undefined> {
    return this.db.transaction(async (run) => {
      const rows = await run<HolidayRow>(
        `UPDATE calendar_holidays
            SET name = $1, start_date = $2::date, end_date = $3::date, updated_at = now()
          WHERE id = $4 AND account_id = $5
          RETURNING id, account_id, name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
                created_by, created_by_name, created_at, updated_at`,
        [v.name, v.startDate, v.endDate, id, accountId],
      );
      if (!rows[0]) return undefined;
      await saveAgents(run, id, v.agents);
      return toHoliday(rows[0], v.agents);
    });
  }

  async delete(accountId: number, id: string): Promise<boolean> {
    const rows = await this.db.query<{ id: string }>('DELETE FROM calendar_holidays WHERE id = $1 AND account_id = $2 RETURNING id', [id, accountId]);
    return rows.length > 0;
  }

  private async attach(rows: HolidayRow[]): Promise<Holiday[]> {
    if (!rows.length) return [];
    return withAgents(rows, await this.db.query<HolidayAgentRow>(AGENTS_OF, [rows.map((r) => r.id)]));
  }
}
