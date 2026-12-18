export const TIME_STEP_MIN = 15;
export const LAST_SLOT_MIN = 24 * 60 - TIME_STEP_MIN;
export const DEFAULT_DURATION_MIN = 30;

const pad = (n: number) => String(n).padStart(2, '0');

export const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** "9:30 AM" */
export function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** "9:30a" */
export function fmtCompact(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)}${h >= 12 ? 'p' : 'a'}`;
}

export const fmtHour = (h: number) => `${h % 12 || 12} ${h >= 12 ? 'PM' : 'AM'}`;

/** "30 mins" under an hour, otherwise "1 hr" / "1.5 hrs". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} mins`;
  const hrs = min / 60;
  return `${Number.isInteger(hrs) ? hrs : parseFloat(hrs.toFixed(2))} ${hrs === 1 ? 'hr' : 'hrs'}`;
}

export function timeSlots(from: number, to: number): number[] {
  const out: number[] = [];
  for (let m = from; m <= to; m += TIME_STEP_MIN) out.push(m);
  return out;
}

/** Default end = start + 30 min, clamped to the last slot of the day. */
export const defaultEnd = (start: string) => toHHMM(Math.min(toMin(start) + DEFAULT_DURATION_MIN, LAST_SLOT_MIN));

/** Rounds a minute-of-day down to the 15-minute step (and keeps room for an end slot). */
export function roundToSlot(minutes: number): number {
  const rounded = Math.floor(minutes / TIME_STEP_MIN) * TIME_STEP_MIN;
  return Math.min(Math.max(rounded, 0), LAST_SLOT_MIN - TIME_STEP_MIN);
}
