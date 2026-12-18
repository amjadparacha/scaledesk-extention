export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

const pad = (n: number) => String(n).padStart(2, '0');

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Weeks start on Monday. */
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const fmt = (d: Date, options: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-US', options);

/** Number of weeks (rows) the month grid of the given month needs. */
export function monthWeeks(year: number, month: number): number {
  const gridStart = startOfWeek(new Date(year, month, 1));
  const lastWeekStart = startOfWeek(new Date(year, month + 1, 0));
  return Math.round((lastWeekStart.getTime() - gridStart.getTime()) / WEEK_MS) + 1;
}

/** First day of the month grid and the day after its last cell. */
export function monthGridRange(year: number, month: number): { start: Date; end: Date } {
  const start = startOfWeek(new Date(year, month, 1));
  return { start, end: addDays(start, monthWeeks(year, month) * 7) };
}

/** Local date + "HH:MM" to a UTC ISO string. */
export function toIso(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).toISOString();
}

export function localDate(iso: string): string {
  return dateKey(new Date(iso));
}

export function localTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
