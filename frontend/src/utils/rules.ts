import { dateKey, toIso } from './date';

export const MAX_TICKET_ID = 2_147_483_647; // largest conversation id Chatwoot can store
export const TICKET_ID_DIGITS = 10;

/** Ticket ID is a whole number: everything else (including "#") is dropped. */
export const sanitizeTicketId = (raw: string): string => raw.replace(/\D/g, '').slice(0, TICKET_ID_DIGITS);

export const isValidTicketId = (id: string): boolean => /^\d{1,10}$/.test(id) && Number(id) >= 1 && Number(id) <= MAX_TICKET_ID;

/** The same text, without leading zeros, as it is looked up and saved. */
export const normalizeTicketId = (id: string): string => String(Number(id));

/** True if a task starting at date + "HH:MM" (local) is earlier than `nowMs`. */
export const startIsPast = (date: string, time: string, nowMs: number): boolean => toIso(date, time) < new Date(nowMs).toISOString();

export const dateIsPast = (date: string, nowMs: number): boolean => date < dateKey(new Date(nowMs));

/** A calendar click is ignored for days before today, and for a slot earlier than now on today. */
export function isPastSlot(date: string, minutesFromMidnight: number | null, nowMs: number): boolean {
  if (dateIsPast(date, nowMs)) return true;
  if (minutesFromMidnight === null || date !== dateKey(new Date(nowMs))) return false;
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, minutesFromMidnight).getTime() < nowMs;
}
