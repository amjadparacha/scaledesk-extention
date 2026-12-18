import { Entry, EntryInput, EntryUpdateInput } from '../types';
import { request } from './client';

export const listEntries = (from: Date, to: Date) =>
  request<Entry[]>('GET', `/api/entries?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`);

export const createEntry = (input: EntryInput) => request<Entry>('POST', '/api/entries', input);

// Only description, date/time and invited agents can be changed; everything else stays as saved
export const updateEntry = (id: string, { description, startsAt, endsAt, attendees }: EntryUpdateInput) =>
  request<Entry>('PATCH', `/api/entries/${encodeURIComponent(id)}`, { description, startsAt, endsAt, attendees });

/** The email subject of a Chatwoot conversation (empty if it has none). */
export const getTicketSubject = (ticketId: string) =>
  request<{ subject: string }>('GET', `/api/tickets/${encodeURIComponent(ticketId)}/subject`).then((r) => r.subject);

export const deleteEntry = (id: string) => request<void>('DELETE', `/api/entries/${encodeURIComponent(id)}`);
