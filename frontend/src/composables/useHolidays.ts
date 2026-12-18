import { computed, ref } from 'vue';
import * as api from '../api/holidays';
import { Holiday, HolidayInput } from '../types';
import { addDays, dateKey, parseKey } from '../utils/date';

export function useHolidays() {
  const holidays = ref<Holiday[]>([]);
  const loadError = ref('');
  const range = ref({ from: '', to: '' }); // the loaded days, inclusive
  let requestId = 0;

  /** Holidays on each loaded day, so the views can look a day up directly. */
  const byDate = computed(() => {
    const map = new Map<string, Holiday[]>();
    if (!range.value.from) return map;
    for (const h of holidays.value) {
      const first = h.startDate > range.value.from ? h.startDate : range.value.from;
      const last = h.endDate < range.value.to ? h.endDate : range.value.to;
      for (let d = parseKey(first), key = first; key <= last; d = addDays(d, 1), key = dateKey(d)) {
        const list = map.get(key) ?? [];
        list.push(h);
        map.set(key, list);
      }
    }
    return map;
  });

  /** Loads the days [from, to) of the calendar; an older answer arriving late never replaces a newer one. */
  async function load(from: Date, to: Date) {
    const id = ++requestId;
    const first = dateKey(from);
    const last = dateKey(addDays(to, -1));
    try {
      const list = await api.listHolidays(first, last);
      if (id !== requestId) return;
      holidays.value = list;
      range.value = { from: first, to: last };
      loadError.value = '';
    } catch (error) {
      if (id !== requestId) return;
      loadError.value = error instanceof Error ? error.message : 'Could not load holidays.';
    }
  }

  function upsert(holiday: Holiday) {
    const exists = holidays.value.some((h) => h.id === holiday.id);
    holidays.value = exists ? holidays.value.map((h) => (h.id === holiday.id ? holiday : h)) : [...holidays.value, holiday];
  }

  async function create(input: HolidayInput) {
    const saved = await api.createHoliday(input);
    upsert(saved);
    return saved;
  }

  async function update(id: string, input: HolidayInput) {
    const saved = await api.updateHoliday(id, input);
    upsert(saved);
    return saved;
  }

  async function remove(id: string) {
    await api.deleteHoliday(id);
    holidays.value = holidays.value.filter((h) => h.id !== id);
  }

  return { holidays, byDate, loadError, load, create, update, remove };
}
