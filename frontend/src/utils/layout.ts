import { DaySegment, Entry, PositionedSegment } from '../types';
import { addDays, dateKey, startOfDay } from './date';

/** Height of one hour in the week/day grid (matches --hour-h in styles.css). */
export const HOUR_H = 56;

/** Splits an entry into the part that falls on each local day it touches. */
export function segmentsOf(entry: Entry): DaySegment[] {
  const start = new Date(entry.startsAt);
  const end = new Date(entry.endsAt);
  const out: DaySegment[] = [];
  for (let day = startOfDay(start); day < end; day = addDays(day, 1)) {
    const next = addDays(day, 1);
    const from = Math.max(start.getTime(), day.getTime());
    const to = Math.min(end.getTime(), next.getTime());
    if (to <= from) continue;
    out.push({
      entry,
      dateKey: dateKey(day),
      startMin: Math.round((from - day.getTime()) / 60000),
      endMin: Math.round((to - day.getTime()) / 60000),
    });
  }
  return out;
}

/** Groups segments by local date, each day sorted by start time. */
export function groupByDate(entries: Entry[]): Map<string, DaySegment[]> {
  const map = new Map<string, DaySegment[]>();
  for (const entry of entries) {
    for (const seg of segmentsOf(entry)) {
      const list = map.get(seg.dateKey) ?? [];
      list.push(seg);
      map.set(seg.dateKey, list);
    }
  }
  for (const list of map.values()) list.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  return map;
}

/** Side-by-side columns for overlapping segments of one day. */
export function layoutDay(list: DaySegment[]): PositionedSegment[] {
  const sorted = [...list].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const out: PositionedSegment[] = [];
  let cluster: PositionedSegment[] = [];
  let clusterEnd = 0;

  const flush = () => {
    const cols: number[] = [];
    for (const seg of cluster) {
      let c = cols.findIndex((end) => end <= seg.startMin);
      if (c === -1) {
        c = cols.length;
        cols.push(0);
      }
      cols[c] = seg.endMin;
      seg.col = c;
    }
    for (const seg of cluster) seg.cols = cols.length;
    out.push(...cluster);
    cluster = [];
  };

  for (const s of sorted) {
    const seg: PositionedSegment = { ...s, col: 0, cols: 1 };
    if (cluster.length && seg.startMin >= clusterEnd) flush();
    clusterEnd = cluster.length ? Math.max(clusterEnd, seg.endMin) : seg.endMin;
    cluster.push(seg);
  }
  flush();
  return out;
}
