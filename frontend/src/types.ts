export type ViewName = 'month' | 'week' | 'day';

/** An agent of the account (from Chatwoot, through the calendar server). */
export interface AgentRef {
  id: number;
  name: string;
}

/** An agent invited to a task. */
export interface Attendee {
  agentId: number;
  agentName: string;
}

/** A task as returned by the API (times are UTC ISO strings). */
export interface Entry {
  id: string;
  agentId: number;
  agentName: string;
  attendees: Attendee[];
  ticketId: string;
  subject: string;
  customerName: string;
  companyName: string;
  description: string;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
}

/** What the form sends; the creating agent and the id are always decided by the server. */
export interface EntryInput {
  ticketId: string;
  subject: string;
  customerName: string;
  companyName: string;
  description: string;
  startsAt: string;
  endsAt: string;
  attendees?: number[]; // invited agents; on an edit, left out when unchanged
}

/** The only fields that can change after a task is created. */
export type EntryUpdateInput = Pick<EntryInput, 'description' | 'startsAt' | 'endsAt' | 'attendees'>;

/** Days off for a group of agents. Dates are calendar days (YYYY-MM-DD), the end day is included. */
export interface Holiday {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  agents: Attendee[];
  createdBy: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface HolidayInput {
  name: string;
  startDate: string;
  endDate: string;
  agents: number[];
}

export interface Agent {
  id: number;
  name: string;
  email: string;
  role: string;
  accountId: number;
}

/** The part of an entry that falls on one local calendar day. */
export interface DaySegment {
  entry: Entry;
  dateKey: string;
  startMin: number; // minutes from local midnight
  endMin: number; // up to 1440
}

export interface PositionedSegment extends DaySegment {
  col: number;
  cols: number;
}
