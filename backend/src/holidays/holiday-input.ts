import { BadRequestException } from '@nestjs/common';
import { parseAgentIds } from '../entries/entry-input';
import { HolidayInput } from './holiday.types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;
const MAX_AGENTS = 200;
const MAX_QUERY_DAYS = 400;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A YYYY-MM-DD string that is a real calendar day, as the UTC midnight in ms; otherwise null. */
export function parseDay(value: unknown): number | null {
  if (typeof value !== 'string' || !DAY.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? null : time;
}

type Body = Record<string, unknown>;

/** Validates a holiday (create and edit send the same fields). Throws 400 with every problem found. */
export function parseHolidayInput(body: unknown): HolidayInput {
  const data = (body && typeof body === 'object' ? body : {}) as Body;
  const errors: string[] = [];

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) errors.push('Holiday name is required');
  if (name.length > 200) errors.push('Holiday name must be at most 200 characters');

  const start = parseDay(data.startDate);
  const end = parseDay(data.endDate);
  if (start === null) errors.push('Start date is required (YYYY-MM-DD)');
  if (end === null) errors.push('End date is required (YYYY-MM-DD)');
  if (start !== null && end !== null) {
    if (end < start) errors.push('End date cannot be before the start date');
    else if ((end - start) / DAY_MS + 1 > MAX_DAYS) errors.push(`A holiday cannot be longer than ${MAX_DAYS} days`);
  }

  const agentIds = parseAgentIds(data.agents, errors, MAX_AGENTS, 'Agents') ?? [];
  if (!agentIds.length && !errors.some((e) => e.startsWith('Agents'))) errors.push('Select at least one agent');

  if (errors.length) throw new BadRequestException(errors);
  return { name, startDate: data.startDate as string, endDate: data.endDate as string, agentIds };
}

/** Validates the `from` / `to` query (YYYY-MM-DD, both inclusive). */
export function parseDayRange(from: unknown, to: unknown): { from: string; to: string } {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start === null || end === null) throw new BadRequestException(['from and to are required (YYYY-MM-DD)']);
  if (end < start) throw new BadRequestException(['to cannot be before from']);
  if ((end - start) / DAY_MS > MAX_QUERY_DAYS) throw new BadRequestException(['The requested range is too large']);
  return { from: from as string, to: to as string };
}
