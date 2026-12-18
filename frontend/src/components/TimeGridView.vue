<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { DaySegment, Entry, Holiday } from '../types';
import { WEEKDAYS, dateKey, fmt } from '../utils/date';
import { entryTooltip, holidayLabel, holidayTooltip, minuteLabel } from '../utils/entry';
import { HOUR_H, layoutDay } from '../utils/layout';
import { isPastSlot } from '../utils/rules';
import { fmtHour, roundToSlot, toHHMM } from '../utils/time';

const props = defineProps<{
  days: Date[];
  today: Date;
  now: Date;
  byDate: Map<string, DaySegment[]>;
  holidaysByDate: Map<string, Holiday[]>;
  agentId: number;
}>();

const emit = defineEmits<{
  open: [entry: Entry, opener: HTMLElement];
  openHoliday: [holiday: Holiday, opener: HTMLElement];
  goto: [key: string];
  create: [payload: { date: string; time: string }];
}>();

const scrollEl = ref<HTMLElement | null>(null);
const isWeek = computed(() => props.days.length > 1);
const todayKey = computed(() => dateKey(props.today));

const columns = computed(() =>
  props.days.map((d) => {
    const key = dateKey(d);
    return {
      key,
      dow: WEEKDAYS[(d.getDay() + 6) % 7],
      dom: d.getDate(),
      ariaLabel: `Open ${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}`,
      isToday: key === todayKey.value,
      isPast: isPastSlot(key, null, props.now.getTime()),
      holidays: props.holidaysByDate.get(key) ?? [],
      items: layoutDay(props.byDate.get(key) ?? []).map((seg) => {
        const height = Math.max(((seg.endMin - seg.startMin) / 60) * HOUR_H, 22);
        return {
          seg,
          short: height < 40,
          style: {
            top: `${(seg.startMin / 60) * HOUR_H}px`,
            height: `${height - 1}px`,
            left: `calc(${(seg.col / seg.cols) * 100}% + 1px)`,
            width: `calc(${100 / seg.cols}% - 3px)`,
          },
        };
      }),
    };
  }),
);

// The all-day row only takes space when a day in view has a holiday
const hasHolidays = computed(() => columns.value.some((c) => c.holidays.length));

const nowTop = computed(() => ((props.now.getHours() * 60 + props.now.getMinutes()) / 60) * HOUR_H);
const rangeKey = computed(() => props.days.map(dateKey).join(','));

function scrollToWorkHours() {
  if (!scrollEl.value) return;
  const showsToday = columns.value.some((c) => c.isToday);
  scrollEl.value.scrollTop = (showsToday ? Math.max(0, props.now.getHours() - 1) : 8) * HOUR_H;
}

onMounted(scrollToWorkHours);
watch(rangeKey, () => nextTick(scrollToWorkHours));

const open = (entry: Entry, e: Event) => emit('open', entry, e.currentTarget as HTMLElement);
const openHoliday = (holiday: Holiday, e: Event) => emit('openHoliday', holiday, e.currentTarget as HTMLElement);

// Clicking an empty spot picks that time, rounded down to the 15-minute step
function onColumnClick(e: MouseEvent, key: string) {
  const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
  const slot = roundToSlot((y / HOUR_H) * 60);
  if (isPastSlot(key, slot, Date.now())) return; // nothing happens for a day or time that has passed
  emit('create', { date: key, time: toHHMM(slot) });
}
</script>

<template>
  <div ref="scrollEl" class="tg__scroll">
    <div class="tg__inner" :style="{ '--cols': days.length, ...(isWeek ? {} : { '--col-min': '0px' }) }">
      <div class="tg__head">
        <div class="tg__corner"></div>
        <template v-for="c in columns" :key="c.key">
          <button
            v-if="isWeek"
            type="button"
            class="tg__dayhead"
            :class="{ 'is-today': c.isToday }"
            :aria-label="c.ariaLabel"
            @click="emit('goto', c.key)"
          >
            <span class="tg__dow">{{ c.dow }}</span><span class="tg__dom">{{ c.dom }}</span>
          </button>
          <div v-else class="tg__dayhead" :class="{ 'is-today': c.isToday }">
            <span class="tg__dow">{{ c.dow }}</span><span class="tg__dom">{{ c.dom }}</span>
          </div>
        </template>
        <template v-if="hasHolidays">
          <div class="tg__corner tg__allday-label">All day</div>
          <div v-for="c in columns" :key="`h-${c.key}`" class="tg__allday">
            <div
              v-for="h in c.holidays"
              :key="h.id"
              class="chip t-holiday"
              role="button"
              tabindex="0"
              :title="holidayTooltip(h)"
              @click.stop="openHoliday(h, $event)"
              @keydown.enter.prevent="openHoliday(h, $event)"
              @keydown.space.prevent="openHoliday(h, $event)"
            >
              <span class="chip__title">{{ holidayLabel(h) }}</span>
            </div>
          </div>
        </template>
      </div>

      <div class="tg__body">
        <div class="tg__gutter">
          <span v-for="h in 23" :key="h" class="tg__hour" :style="{ top: `${h * HOUR_H}px` }">{{ fmtHour(h) }}</span>
        </div>
        <div
          v-for="c in columns"
          :key="c.key"
          class="tg__col"
          :class="{ 'is-today': c.isToday, 'is-past': c.isPast }"
          @click="onColumnClick($event, c.key)"
        >
          <div v-if="c.isToday" class="now-line" :style="{ top: `${nowTop}px` }"></div>
          <div
            v-for="item in c.items"
            :key="item.seg.entry.id"
            class="ev"
            :class="[item.seg.entry.agentId === agentId ? 't-mine' : 't-other', { 'ev--short': item.short }]"
            role="button"
            tabindex="0"
            :style="item.style"
            :title="entryTooltip(item.seg.entry)"
            @click.stop="open(item.seg.entry, $event)"
            @keydown.enter.prevent="open(item.seg.entry, $event)"
            @keydown.space.prevent="open(item.seg.entry, $event)"
          >
            <span class="ev__title">{{ item.seg.entry.subject }}</span>
            <template v-if="item.short">
              <span class="ev__meta">
                {{ item.seg.entry.customerName }} · {{ item.seg.entry.ticketId }} · {{ item.seg.entry.agentName }}
              </span>
            </template>
            <template v-else>
              <span class="ev__meta">{{ item.seg.entry.customerName }} · {{ item.seg.entry.ticketId }}</span>
              <span class="ev__meta">Agent: {{ item.seg.entry.agentName }}</span>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
