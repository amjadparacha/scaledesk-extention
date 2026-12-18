import { BadRequestException } from '@nestjs/common';
import { EntryInput, EntryUpdate } from './entry.types';
import { normalizeTicketId } from './ticket-id';

const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = 400 * 24 * 60 * 60 * 1000;
const ISO_START = /^\d{4}-\d{2}-\d{2}T/;

const TEXT_FIELDS = [
  { key: 'ticketId', label: 'Ticket ID', max: 100, required: true },
  { key: 'subject', label: 'Subject', max: 200, required: true },
  { key: 'customerName', label: 'Project name', max: 200, required: true },
  { key: 'companyName', label: 'Customer/Company name', max: 200, required: true },
  { key: 'description', label: 'Description', max: 5000, required: false },
] as const;

function parseInstant(value: unknown): number | null {
  if (typeof value !== 'string' || !ISO_START.test(value)) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

type Body = Record<string, unknown>;
const asBody = (body: unknown): Body => (body && typeof body === 'object' ? body : {}) as Body;

/** Start and end of a booking, validated together. */
function parseTimes(data: Body, errors: string[]): { start: number; end: number } | null {
  const start = parseInstant(data.startsAt);
  const end = parseInstant(data.endsAt);
  if (start === null) errors.push('Start time is required (ISO 8601)');
  if (end === null) errors.push('End time is required (ISO 8601)');
  if (start === null || end === null) return null;
  if (end <= start) errors.push('End time must be after the start time');
  else if (end - start > MAX_DURATION_MS) errors.push('A task cannot be longer than 24 hours');
  return { start, end };
}

const MAX_ATTENDEES = 20;

/** Agent ids from the browser: undefined when the field is absent, otherwise a list of unique positive integers. */
export function parseAgentIds(value: unknown, errors: string[], max: number, label: string): number[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => !Number.isInteger(v) || v <= 0)) {
    errors.push(`${label} must be a list of agent ids`);
    return undefined;
  }
  const ids = [...new Set(value as number[])];
  if (ids.length > max) errors.push(`${label}: at most ${max} agents`);
  return ids;
}

function parseDescription(data: Body, errors: string[]): string {
  const value = typeof data.description === 'string' ? data.description.trim() : '';
  if (value.length > 5000) errors.push('Description must be at most 5000 characters');
  return value;
}

/** Validates the body of a new booking. Throws 400 with every problem found. */
export function parseEntryInput(body: unknown): EntryInput {
  const data = asBody(body);
  const errors: string[] = [];
  const text: Record<string, string> = {};

  for (const { key, label, max, required } of TEXT_FIELDS) {
    if (key === 'description') continue;
    const value = typeof data[key] === 'string' ? (data[key] as string).trim() : '';
    if (required && !value) errors.push(`${label} is required`);
    if (value.length > max) errors.push(`${label} must be at most ${max} characters`);
    text[key] = value;
  }

  // The ticket id is a Chatwoot conversation id: whole number, "#" ignored
  if (text.ticketId) {
    const ticketId = normalizeTicketId(text.ticketId);
    if (ticketId === null) errors.push('Ticket ID must be a whole number');
    else text.ticketId = ticketId;
  }

  const description = parseDescription(data, errors);
  const attendeeIds = parseAgentIds(data.attendees, errors, MAX_ATTENDEES, 'Invited agents') ?? [];
  const times = parseTimes(data, errors);
  if (errors.length || !times) throw new BadRequestException(errors);

  return {
    ticketId: text.ticketId,
    subject: text.subject,
    customerName: text.customerName,
    companyName: text.companyName,
    description,
    attendeeIds,
    startsAt: new Date(times.start).toISOString(),
    endsAt: new Date(times.end).toISOString(),
  };
}

/**
 * Validates the body of an edit. Only the date/time, the description and the invited agents can change;
 * any other field in the request is ignored.
 */
export function parseEntryUpdate(body: unknown): EntryUpdate {
  const data = asBody(body);
  const errors: string[] = [];
  const description = parseDescription(data, errors);
  const attendeeIds = parseAgentIds(data.attendees, errors, MAX_ATTENDEES, 'Invited agents');
  const times = parseTimes(data, errors);
  if (errors.length || !times) throw new BadRequestException(errors);
  return { description, startsAt: new Date(times.start).toISOString(), endsAt: new Date(times.end).toISOString(), attendeeIds };
}

/** Validates the `from` / `to` query of the list endpoint (epoch milliseconds). */
export function parseRange(from: unknown, to: unknown): { from: number; to: number } {
  const start = parseInstant(from);
  const end = parseInstant(to);
  if (start === null || end === null) throw new BadRequestException(['from and to are required (ISO 8601)']);
  if (end <= start) throw new BadRequestException(['to must be after from']);
  if (end - start > MAX_RANGE_MS) throw new BadRequestException(['The requested range is too large']);
  return { from: start, to: end };
}
