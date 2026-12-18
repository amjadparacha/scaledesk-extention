import { computed, ref } from 'vue';
import * as api from '../api/entries';
import { Entry, EntryInput, EntryUpdateInput } from '../types';
import { groupByDate } from '../utils/layout';

export function useEntries() {
  const entries = ref<Entry[]>([]);
  const loadError = ref('');
  let requestId = 0;

  const byDate = computed(() => groupByDate(entries.value));

  /** Loads a range; an older answer arriving late never replaces a newer one. */
  async function load(from: Date, to: Date) {
    const id = ++requestId;
    try {
      const list = await api.listEntries(from, to);
      if (id !== requestId) return;
      entries.value = list;
      loadError.value = '';
    } catch (error) {
      if (id !== requestId) return;
      loadError.value = error instanceof Error ? error.message : 'Could not load tasks.';
    }
  }

  // Replacing by id keeps one record per task
  function upsert(entry: Entry) {
    const index = entries.value.findIndex((e) => e.id === entry.id);
    if (index === -1) entries.value = [...entries.value, entry];
    else entries.value = entries.value.map((e) => (e.id === entry.id ? entry : e));
  }

  async function create(input: EntryInput) {
    const saved = await api.createEntry(input);
    upsert(saved);
    return saved;
  }

  async function update(id: string, input: EntryUpdateInput) {
    const saved = await api.updateEntry(id, input);
    upsert(saved);
    return saved;
  }

  async function remove(id: string) {
    await api.deleteEntry(id);
    entries.value = entries.value.filter((e) => e.id !== id);
  }

  return { entries, byDate, loadError, load, create, update, remove };
}
