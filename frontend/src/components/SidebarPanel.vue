<script setup lang="ts">
import { computed } from 'vue';
import { WEEKDAYS, addDays, dateKey, fmt } from '../utils/date';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  mini: Date; // first day of the month shown
  selected: Date;
  today: Date;
  start: Date; // first cell of the 6-week grid
  datesWithEntries: Set<string>;
  showHolidays: boolean;
}>();

const emit = defineEmits<{
  close: [];
  pick: [date: Date];
  shift: [dir: number];
  quick: [offset: number];
  addHoliday: [];
  'update:showHolidays': [value: boolean];
}>();

const cells = computed(() => {
  const selectedKey = dateKey(props.selected);
  const todayKey = dateKey(props.today);
  return Array.from({ length: 42 }, (_, i) => {
    const d = addDays(props.start, i);
    const key = dateKey(d);
    return {
      d,
      key,
      label: fmt(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
      classes: {
        'is-outside': d.getMonth() !== props.mini.getMonth(),
        'is-today': key === todayKey,
        'is-selected': key === selectedKey,
        'has-events': props.datesWithEntries.has(key),
      },
      isSelected: key === selectedKey,
    };
  });
});

const QUICK = [
  { label: 'Today', offset: 0 },
  { label: 'Tomorrow', offset: 1 },
  { label: 'Next week', offset: 7 },
];
</script>

<template>
  <aside id="sidebar" class="sidebar" aria-label="Calendar sidebar">
    <div class="sidebar__head">
      <h2>Calendar</h2>
      <button class="icon-btn" type="button" aria-label="Collapse sidebar" @click="emit('close')">
        <AppIcon name="collapse" />
      </button>
    </div>

    <section class="mini" aria-label="Mini calendar">
      <div class="mini__head">
        <strong>{{ fmt(mini, { month: 'long', year: 'numeric' }) }}</strong>
        <div class="mini__nav">
          <button class="icon-btn icon-btn--sm" type="button" aria-label="Previous month" @click="emit('shift', -1)">
            <AppIcon name="left" />
          </button>
          <button class="icon-btn icon-btn--sm" type="button" aria-label="Next month" @click="emit('shift', 1)">
            <AppIcon name="right" />
          </button>
        </div>
      </div>
      <div class="mini__grid">
        <div v-for="w in WEEKDAYS" :key="w" class="mini__dow">{{ w[0] }}</div>
        <button
          v-for="c in cells"
          :key="c.key"
          type="button"
          class="mini__day"
          :class="c.classes"
          :aria-label="c.label"
          :aria-current="c.isSelected ? 'date' : undefined"
          @click="emit('pick', c.d)"
        >
          {{ c.d.getDate() }}
        </button>
      </div>
    </section>

    <section class="sidebar__section" aria-label="Quick date navigation">
      <h3>Quick navigation</h3>
      <div class="quick">
        <button v-for="q in QUICK" :key="q.label" class="btn btn--ghost" type="button" @click="emit('quick', q.offset)">
          {{ q.label }}
        </button>
      </div>
    </section>

    <section class="sidebar__section" aria-label="Task colours">
      <h3>Tasks</h3>
      <ul class="legend">
        <li class="t-mine"><i></i>My tasks</li>
        <li class="t-other"><i></i>Other agents</li>
      </ul>
    </section>

    <section class="sidebar__section" aria-label="Holidays">
      <h3>Holidays</h3>
      <button class="btn btn--secondary sidebar__add" type="button" @click="emit('addHoliday')">
        <AppIcon name="plus" /><span>Add Holiday Calendar</span>
      </button>
      <label class="check">
        <input type="checkbox" :checked="showHolidays" @change="emit('update:showHolidays', ($event.target as HTMLInputElement).checked)" />
        <span class="check__legend t-holiday"><i></i>Show holidays</span>
      </label>
    </section>
  </aside>
</template>
