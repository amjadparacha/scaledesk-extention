import { Entry, Holiday } from '../types';
import { fmt, localTime, parseKey } from './date';
import { fmtTime, toHHMM } from './time';

/** Label for a minute-of-day (1440 means the end of the day). */
export const minuteLabel = (min: number) => fmtTime(toHHMM(min % 1440));

export const entryTimeRange = (e: Entry) => `${fmtTime(localTime(e.startsAt))} – ${fmtTime(localTime(e.endsAt))}`;

export const entryTooltip = (e: Entry) =>
  [entryTimeRange(e), e.subject, `${e.customerName} · ${e.ticketId}`, `Agent: ${e.agentName}`].join(' · ');

export const monthLabel = (e: Entry) => [`${e.customerName} · ${e.ticketId}`, e.subject, e.agentName].join(' · ');

/** Names of the agents on a holiday for a small label: two names, then "+N". */
export const agentSummary = (agents: Array<{ agentName: string }>) =>
  agents.length <= 2 ? agents.map((a) => a.agentName).join(', ') : `${agents[0].agentName}, ${agents[1].agentName} +${agents.length - 2}`;

export const holidayLabel = (h: Holiday) => `${h.name} · ${agentSummary(h.agents)}`;

export const holidayTooltip = (h: Holiday) =>
  `Holiday: ${h.name} · ${holidayDates(h)} · ${h.agents.map((a) => a.agentName).join(', ')}`;

/** "Dec 24" for one day, "Dec 24 – Dec 26, 2026" for a range. */
export function holidayDates(h: Holiday): string {
  const opts = { month: 'short', day: 'numeric' } as const;
  const start = parseKey(h.startDate);
  const end = parseKey(h.endDate);
  if (h.startDate === h.endDate) return fmt(start, { ...opts, year: 'numeric' });
  return `${fmt(start, opts)} – ${fmt(end, { ...opts, year: 'numeric' })}`;
}
