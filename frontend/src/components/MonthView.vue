<script setup lang="ts">
import { computed } from 'vue';
import { DaySegment, Entry, Holiday } from '../types';
import { WEEKDAYS, addDays, dateKey, fmt, monthWeeks, startOfWeek } from '../utils/date';
import { entryTooltip, holidayLabel, holidayTooltip, monthLabel } from '../utils/entry';
import { isPastSlot } from '../utils/rules';
import { fmtCompact, toHHMM } from '../utils/time';

const MAX_CHIPS = 3;

type Item = { kind: 'holiday'; id: string; holiday: Holiday } | { kind: 'entry'; id: string; seg: DaySegment };

const props = defineProps<{
  date: Date;
  today: Date;
  byDate: Map<string, DaySegment[]>;
  holidaysByDate: Map<string, Holiday[]>;
  agentId: number;
}>();

const emit = defineEmits<{
  open: [entry: Entry, opener: HTMLElement];
  openHoliday: [holiday: Holiday, opener: HTMLElement];
  goto: [key: string];
  create: [date: string];
}>();

const weeks = computed(() => monthWeeks(props.date.getFullYear(), props.date.getMonth()));

const cells = computed(() => {
  const month = props.date.getMonth();
  const start = startOfWeek(new Date(props.date.getFullYear(), month, 1));
  const todayKey = dateKey(props.today);
  const selectedKey = dateKey(props.date);
  return Array.from({ length: weeks.value * 7 }, (_, i) => {
    const d = addDays(start, i);
    const key = dateKey(d);
    // holidays first, then the day's tasks; together they share the visible rows
    const list: Item[] = [
      ...(props.holidaysByDate.get(key) ?? []).map((holiday): Item => ({ kind: 'holiday', id: `h-${holiday.id}`, holiday })),
      ...(props.byDate.get(key) ?? []).map((seg): Item => ({ kind: 'entry', id: seg.entry.id, seg })),
    ];
    return {
      key,
      label: d.getDate() === 1 ? fmt(d, { month: 'short', day: 'numeric' }) : String(d.getDate()),
      ariaLabel: `Open ${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}`,
      shown: list.slice(0, MAX_CHIPS),
      extra: list.length - MAX_CHIPS,
      past: isPastSlot(key, null, Date.now()),
      classes: { 'is-outside': d.getMonth() !== month, 'is-today': key === todayKey },
      selected: key === selectedKey,
    };
  });
});

const open = (entry: Entry, e: Event) => emit('open', entry, e.currentTarget as HTMLElement);
const openHoliday = (holiday: Holiday, e: Event) => emit('openHoliday', holiday, e.currentTarget as HTMLElement);
</script>

<template>
  <div class="month">
    <div class="month__dow" aria-hidden="true">
      <div v-for="w in WEEKDAYS" :key="w">{{ w }}</div>
    </div>
    <div class="month__grid" role="grid" :style="{ '--weeks': weeks }">
      <div
        v-for="c in cells"
        :key="c.key"
        class="month__cell"
        :class="[c.classes, { 'is-past': c.past }]"
        role="gridcell"
        :aria-selected="c.selected ? 'true' : undefined"
        @click="!c.past && emit('create', c.key)"
      >
        <button type="button" class="month__daynum" :aria-label="c.ariaLabel" @click.stop="emit('goto', c.key)">
          {{ c.label }}
        </button>
        <div class="month__events">
          <template v-for="item in c.shown" :key="item.id">
            <div
              v-if="item.kind === 'holiday'"
              class="chip t-holiday"
              role="button"
              tabindex="0"
              :title="holidayTooltip(item.holiday)"
              @click.stop="openHoliday(item.holiday, $event)"
              @keydown.enter.prevent="openHoliday(item.holiday, $event)"
              @keydown.space.prevent="openHoliday(item.holiday, $event)"
            >
              <span class="chip__title">{{ holidayLabel(item.holiday) }}</span>
            </div>
            <div
              v-else
              class="chip"
              :class="item.seg.entry.agentId === agentId ? 't-mine' : 't-other'"
              role="button"
              tabindex="0"
              :title="entryTooltip(item.seg.entry)"
              @click.stop="open(item.seg.entry, $event)"
              @keydown.enter.prevent="open(item.seg.entry, $event)"
              @keydown.space.prevent="open(item.seg.entry, $event)"
            >
              <span class="chip__time">{{ fmtCompact(toHHMM(item.seg.startMin)) }}</span>
              <span class="chip__title">{{ monthLabel(item.seg.entry) }}</span>
            </div>
          </template>
        </div>
        <button v-if="c.extra > 0" type="button" class="more" @click.stop="emit('goto', c.key)">
          +{{ c.extra }}<span class="hide-sm"> more</span>
        </button>
      </div>
    </div>
  </div>
</template>
