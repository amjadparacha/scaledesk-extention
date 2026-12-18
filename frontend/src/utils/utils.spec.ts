import { describe, expect, it } from 'vitest';
import { Entry } from '../types';
import { dateKey, localDate, localTime, monthWeeks, parseKey, startOfWeek, toIso } from './date';
import { groupByDate, layoutDay, segmentsOf } from './layout';
import { agentSummary, holidayDates, holidayLabel } from './entry';
import { Holiday } from '../types';
import { defaultEnd, formatDuration, fmtCompact, fmtTime, roundToSlot, timeSlots } from './time';

const entry = (startsAt: string, endsAt: string, id = 'e'): Entry => ({
  id, agentId: 1, agentName: 'A', attendees: [], ticketId: '#1', subject: 'S', customerName: 'C', companyName: 'Co',
  description: '', startsAt, endsAt, createdAt: '', updatedAt: '',
});

describe('date', () => {
  it('round-trips local date and time through ISO', () => {
    const iso = toIso('2026-03-05', '09:45');
    expect(localDate(iso)).toBe('2026-03-05');
    expect(localTime(iso)).toBe('09:45');
  });
  it('parses and formats keys', () => {
    expect(dateKey(parseKey('2026-12-06'))).toBe('2026-12-06');
  });
  it('starts weeks on Monday', () => {
    expect(dateKey(startOfWeek(parseKey('2026-12-06')))).toBe('2026-11-30'); // Sunday
    expect(dateKey(startOfWeek(parseKey('2026-12-07')))).toBe('2026-12-07'); // Monday
  });
  it('counts month grid weeks', () => {
    expect(monthWeeks(2027, 1)).toBe(4); // Feb 2027: Monday start, 28 days
    expect(monthWeeks(2026, 1)).toBe(5); // Feb 2026 starts on a Sunday
    expect(monthWeeks(2026, 2)).toBe(6); // Mar 2026 grid needs six rows
  });
});

describe('time', () => {
  it('formats times', () => {
    expect(fmtTime('00:00')).toBe('12:00 AM');
    expect(fmtTime('13:15')).toBe('1:15 PM');
    expect(fmtCompact('09:30')).toBe('9:30a');
  });
  it('formats durations', () => {
    expect(formatDuration(15)).toBe('15 mins');
    expect(formatDuration(60)).toBe('1 hr');
    expect(formatDuration(90)).toBe('1.5 hrs');
    expect(formatDuration(120)).toBe('2 hrs');
  });
  it('builds 15-minute slots and defaults', () => {
    expect(timeSlots(0, 45)).toEqual([0, 15, 30, 45]);
    expect(defaultEnd('10:00')).toBe('10:30');
    expect(defaultEnd('23:45')).toBe('23:45');
  });
  it('rounds clicks down to the slot', () => {
    expect(roundToSlot(67)).toBe(60);
    expect(roundToSlot(2000)).toBe(23 * 60 + 30);
    expect(roundToSlot(-5)).toBe(0);
  });
});

describe('layout', () => {
  it('keeps a same-day entry as one segment', () => {
    const segs = segmentsOf(entry(toIso('2026-03-05', '10:00'), toIso('2026-03-05', '11:00')));
    expect(segs).toHaveLength(1);
    expect(segs[0]).toMatchObject({ dateKey: '2026-03-05', startMin: 600, endMin: 660 });
  });
  it('clips an entry crossing local midnight into two days', () => {
    const segs = segmentsOf(entry(toIso('2026-03-05', '23:00'), toIso('2026-03-06', '01:00')));
    expect(segs.map((s) => [s.dateKey, s.startMin, s.endMin])).toEqual([
      ['2026-03-05', 1380, 1440],
      ['2026-03-06', 0, 60],
    ]);
  });
  it('groups by date sorted by start', () => {
    const a = entry(toIso('2026-03-05', '11:00'), toIso('2026-03-05', '12:00'), 'a');
    const b = entry(toIso('2026-03-05', '09:00'), toIso('2026-03-05', '10:00'), 'b');
    expect(groupByDate([a, b]).get('2026-03-05')!.map((s) => s.entry.id)).toEqual(['b', 'a']);
  });
  it('places overlapping entries side by side', () => {
    const list = groupByDate([
      entry(toIso('2026-03-05', '10:00'), toIso('2026-03-05', '11:00'), 'a'),
      entry(toIso('2026-03-05', '10:30'), toIso('2026-03-05', '11:30'), 'b'),
      entry(toIso('2026-03-05', '12:00'), toIso('2026-03-05', '13:00'), 'c'),
    ]).get('2026-03-05')!;
    const out = layoutDay(list);
    expect(out.find((s) => s.entry.id === 'a')).toMatchObject({ col: 0, cols: 2 });
    expect(out.find((s) => s.entry.id === 'b')).toMatchObject({ col: 1, cols: 2 });
    expect(out.find((s) => s.entry.id === 'c')).toMatchObject({ col: 0, cols: 1 });
  });
});

import { dateIsPast, isPastSlot, isValidTicketId, normalizeTicketId, sanitizeTicketId, startIsPast } from './rules';

describe('rules', () => {
  const now = new Date(2026, 11, 9, 10, 7).getTime(); // 9 Dec 2026, 10:07 local

  it('keeps only digits in a ticket id', () => {
    expect(sanitizeTicketId('#123')).toBe('123');
    expect(sanitizeTicketId('12a3-4 ')).toBe('1234');
    expect(sanitizeTicketId('abc')).toBe('');
    expect(sanitizeTicketId('123456789012')).toBe('1234567890');
  });
  it('validates ticket ids', () => {
    expect(isValidTicketId('1')).toBe(true);
    expect(isValidTicketId('0')).toBe(false);
    expect(isValidTicketId('')).toBe(false);
    expect(isValidTicketId('2147483648')).toBe(false);
    expect(normalizeTicketId('0042')).toBe('42');
  });
  it('detects past dates and start times', () => {
    expect(dateIsPast('2026-12-08', now)).toBe(true);
    expect(dateIsPast('2026-12-09', now)).toBe(false);
    expect(startIsPast('2026-12-09', '10:00', now)).toBe(true);
    expect(startIsPast('2026-12-09', '10:15', now)).toBe(false);
    expect(startIsPast('2026-12-10', '00:00', now)).toBe(false);
  });
  it('ignores clicks on past days and earlier slots today only', () => {
    expect(isPastSlot('2026-12-08', null, now)).toBe(true);
    expect(isPastSlot('2026-12-09', null, now)).toBe(false); // month cell of today
    expect(isPastSlot('2026-12-09', 10 * 60, now)).toBe(true); // 10:00 < 10:07
    expect(isPastSlot('2026-12-09', 10 * 60 + 15, now)).toBe(false);
    expect(isPastSlot('2026-12-10', 0, now)).toBe(false);
  });
});

describe('holidays', () => {
  const agents = (...names: string[]) => names.map((agentName, i) => ({ agentId: i + 1, agentName }));
  const holiday = (startDate: string, endDate: string, names: string[]): Holiday => ({
    id: 'h', name: 'Break', startDate, endDate, agents: agents(...names), createdBy: 1, createdByName: 'A', createdAt: '', updatedAt: '',
  });
  it('summarises the agents: two names, then a count', () => {
    expect(agentSummary(agents('Ann'))).toBe('Ann');
    expect(agentSummary(agents('Ann', 'Bob'))).toBe('Ann, Bob');
    expect(agentSummary(agents('Ann', 'Bob', 'Cy', 'Di'))).toBe('Ann, Bob +2');
    expect(holidayLabel(holiday('2026-12-24', '2026-12-26', ['Ann', 'Bob', 'Cy']))).toBe('Break · Ann, Bob +1');
  });
  it('formats one day and a range without shifting the day', () => {
    expect(holidayDates(holiday('2026-12-24', '2026-12-24', ['Ann']))).toBe('Dec 24, 2026');
    expect(holidayDates(holiday('2026-12-24', '2026-12-26', ['Ann']))).toBe('Dec 24 – Dec 26, 2026');
  });
});
