/** An agent invited to a task. */
export interface Attendee {
  agentId: number;
  agentName: string; // from Chatwoot's agent list when invited
}

export interface EntryInput {
  ticketId: string;
  subject: string;
  customerName: string;
  companyName: string;
  description: string;
  startsAt: string; // ISO 8601, UTC
  endsAt: string; // ISO 8601, UTC
  attendeeIds: number[]; // agents invited by the creator
}

/** The only fields that can change after a booking is created. attendeeIds absent = invitations unchanged. */
export type EntryUpdate = Pick<EntryInput, 'description' | 'startsAt' | 'endsAt'> & { attendeeIds?: number[] };

export interface Entry extends Omit<EntryInput, 'attendeeIds'> {
  id: string;
  accountId: number;
  agentId: number;
  agentName: string; // creator's name from the token when the entry was saved
  attendees: Attendee[];
  createdAt: string;
  updatedAt: string;
}

/** What the server saves for a new booking; agent and account come from the verified token. */
export type NewBooking = Omit<EntryInput, 'attendeeIds'> & { accountId: number; agentId: number; agentName: string; attendees: Attendee[] };

/** What the API returns (the account id stays server side). */
export type EntryDto = Omit<Entry, 'accountId'>;

export const toDto = ({ accountId: _accountId, ...dto }: Entry): EntryDto => dto;
