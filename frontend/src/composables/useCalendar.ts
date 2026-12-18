import { computed, onBeforeUnmount, ref } from 'vue';
import { ViewName } from '../types';
import { addDays, fmt, monthGridRange, parseKey, startOfDay, startOfWeek } from '../utils/date';

export function useCalendar() {
  const now = ref(new Date());
  const timer = setInterval(() => (now.value = new Date()), 60_000);
  onBeforeUnmount(() => clearInterval(timer));

  const today = computed(() => startOfDay(now.value));
  const view = ref<ViewName>('month');
  const date = ref(startOfDay(new Date()));
  const mini = ref(new Date(date.value.getFullYear(), date.value.getMonth(), 1));

  const title = computed(() => {
    const d = date.value;
    if (view.value === 'month') return fmt(d, { month: 'long', year: 'numeric' });
    if (view.value === 'day') return fmt(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const s = startOfWeek(d);
    const e = addDays(s, 6);
    if (s.getFullYear() !== e.getFullYear()) {
      return `${fmt(s, { month: 'short', day: 'numeric', year: 'numeric' })} – ${fmt(e, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    if (s.getMonth() !== e.getMonth()) {
      return `${fmt(s, { month: 'short', day: 'numeric' })} – ${fmt(e, { month: 'short', day: 'numeric' })}, ${e.getFullYear()}`;
    }
    return `${fmt(s, { month: 'short' })} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
  });

  const weekDays = computed(() => {
    const s = startOfWeek(date.value);
    return Array.from({ length: 7 }, (_, i) => addDays(s, i));
  });

  /** Days of the main view [start, end). */
  const visibleRange = computed(() => {
    const d = date.value;
    if (view.value === 'month') return monthGridRange(d.getFullYear(), d.getMonth());
    if (view.value === 'week') return { start: startOfWeek(d), end: addDays(startOfWeek(d), 7) };
    return { start: d, end: addDays(d, 1) };
  });

  /** The mini calendar always shows 6 weeks. */
  const miniRange = computed(() => {
    const start = startOfWeek(new Date(mini.value.getFullYear(), mini.value.getMonth(), 1));
    return { start, end: addDays(start, 42) };
  });

  /** Everything that must be loaded: the main view plus the mini calendar's dots. */
  const loadRange = computed(() => ({
    from: new Date(Math.min(visibleRange.value.start.getTime(), miniRange.value.start.getTime())),
    to: new Date(Math.max(visibleRange.value.end.getTime(), miniRange.value.end.getTime())),
  }));

  function setDate(d: Date) {
    date.value = startOfDay(d);
    mini.value = new Date(d.getFullYear(), d.getMonth(), 1);
  }

  function navigate(dir: 1 | -1) {
    const d = date.value;
    if (view.value === 'month') {
      const first = new Date(d.getFullYear(), d.getMonth() + dir, 1);
      const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      setDate(new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), daysInMonth)));
    } else {
      setDate(addDays(d, dir * (view.value === 'week' ? 7 : 1)));
    }
  }

  function shiftMini(dir: number) {
    mini.value = new Date(mini.value.getFullYear(), mini.value.getMonth() + dir, 1);
  }

  function openDay(key: string) {
    view.value = 'day';
    setDate(parseKey(key));
  }

  return { now, today, view, date, mini, title, weekDays, miniRange, loadRange, setDate, navigate, shiftMini, openDay };
}
