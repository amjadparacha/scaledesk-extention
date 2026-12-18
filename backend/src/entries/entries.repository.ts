import { Injectable } from '@nestjs/common';
import { DatabaseService, Runner } from '../database/database.service';
import { Attendee, Entry, EntryUpdate, NewBooking } from './entry.types';

// All SQL of the calendar lives in the repository files. Statements are fixed text and every value
// is passed as a parameter ($1, $2, ...); nothing is ever concatenated into SQL.

const MAX_ROWS = 2000;

interface BookingRow {
  id: string;
  account_id: number;
  agent_id: number;
  agent_name: string;
  ticket_id: string;
  subject: string;
  customer_name: string;
  company_name: string;
  description: string;
  starts_at: Date;
  ends_at: Date;
  created_at: Date;
  updated_at: Date;
}

interface AttendeeRow {
  booking_id: string;
  agent_id: number;
  agent_name: string;
}

const toEntry = (r: BookingRow, attendees: Attendee[]): Entry => ({
  id: r.id,
  accountId: r.account_id,
  agentId: r.agent_id,
  agentName: r.agent_name,
  attendees,
  ticketId: r.ticket_id,
  subject: r.subject,
  customerName: r.customer_name,
  companyName: r.company_name,
  description: r.description,
  startsAt: r.starts_at.toISOString(),
  endsAt: r.ends_at.toISOString(),
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const ATTENDEES_OF = `SELECT booking_id, agent_id, agent_name FROM calendar_booking_attendees
                       WHERE booking_id = ANY($1::uuid[]) ORDER BY agent_name, agent_id`;

/** Joins the bookings with their invited agents. */
function withAttendees(rows: BookingRow[], attendeeRows: AttendeeRow[]): Entry[] {
  const byBooking = new Map<string, Attendee[]>();
  for (const a of attendeeRows) {
    const list = byBooking.get(a.booking_id) ?? [];
    list.push({ agentId: a.agent_id, agentName: a.agent_name });
    byBooking.set(a.booking_id, list);
  }
  return rows.map((r) => toEntry(r, byBooking.get(r.id) ?? []));
}

/** Replaces the invited agents of a booking. */
async function saveAttendees(run: Runner, bookingId: string, attendees: Attendee[]): Promise<void> {
  await run('DELETE FROM calendar_booking_attendees WHERE booking_id = $1', [bookingId]);
  if (!attendees.length) return;
  await run(
    `INSERT INTO calendar_booking_attendees (booking_id, agent_id, agent_name)
     SELECT $1, a.agent_id, a.agent_name FROM unnest($2::int[], $3::text[]) AS a(agent_id, agent_name)`,
    [bookingId, attendees.map((a) => a.agentId), attendees.map((a) => a.agentName)],
  );
}

@Injectable()
export class EntriesRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Bookings of the account that overlap [from, to) in epoch milliseconds. */
  async findInRange(accountId: number, from: number, to: number): Promise<Entry[]> {
    const rows = await this.db.query<BookingRow>(
      `SELECT * FROM calendar_bookings
        WHERE account_id = $1 AND starts_at < $3 AND ends_at > $2
        ORDER BY starts_at, id
        LIMIT $4`,
      [accountId, new Date(from), new Date(to), MAX_ROWS],
    );
    return this.attach(rows);
  }

  async insert(b: NewBooking): Promise<Entry> {
    return this.db.transaction(async (run) => {
      const rows = await run<BookingRow>(
        `INSERT INTO calendar_bookings
           (account_id, agent_id, agent_name, ticket_id, subject, customer_name, company_name, description, starts_at, ends_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [b.accountId, b.agentId, b.agentName, b.ticketId, b.subject, b.customerName, b.companyName, b.description, b.startsAt, b.endsAt],
      );
      await saveAttendees(run, rows[0].id, b.attendees);
      return toEntry(rows[0], b.attendees);
    });
  }

  /**
   * Changes date/time, description and (when given) the invited agents, and only if the booking
   * belongs to this account AND this agent.
   */
  async updateOwned(
    accountId: number,
    agentId: number,
    id: string,
    input: Omit<EntryUpdate, 'attendeeIds'>,
    attendees?: Attendee[],
  ): Promise<Entry | undefined> {
    return this.db.transaction(async (run) => {
      const rows = await run<BookingRow>(
        `UPDATE calendar_bookings
            SET description = $1, starts_at = $2, ends_at = $3, updated_at = now()
          WHERE id = $4 AND account_id = $5 AND agent_id = $6
          RETURNING *`,
        [input.description, input.startsAt, input.endsAt, id, accountId, agentId],
      );
      if (!rows[0]) return undefined;
      if (attendees) await saveAttendees(run, id, attendees);
      const current = await run<AttendeeRow>(ATTENDEES_OF, [[id]]);
      return withAttendees(rows, current)[0];
    });
  }

  /** Deletes only if the booking belongs to this account AND this agent; false otherwise. */
  async deleteOwned(accountId: number, agentId: number, id: string): Promise<boolean> {
    const rows = await this.db.query<{ id: string }>(
      'DELETE FROM calendar_bookings WHERE id = $1 AND account_id = $2 AND agent_id = $3 RETURNING id',
      [id, accountId, agentId],
    );
    return rows.length > 0;
  }

  /** A booking of this account, whoever created it. */
  async findInAccount(accountId: number, id: string): Promise<Entry | undefined> {
    const rows = await this.db.query<BookingRow>('SELECT * FROM calendar_bookings WHERE id = $1 AND account_id = $2', [id, accountId]);
    return (await this.attach(rows))[0];
  }

  private async attach(rows: BookingRow[]): Promise<Entry[]> {
    if (!rows.length) return [];
    const attendeeRows = await this.db.query<AttendeeRow>(ATTENDEES_OF, [rows.map((r) => r.id)]);
    return withAttendees(rows, attendeeRows);
  }
}
