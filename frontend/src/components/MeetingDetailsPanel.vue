<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { Entry } from '../types';
import { fmt, localDate } from '../utils/date';
import { entryTimeRange } from '../utils/entry';
import { fmtTime } from '../utils/time';
import { localTime } from '../utils/date';
import AppIcon from './AppIcon.vue';

const props = defineProps<{ entry: Entry; canEdit: boolean }>();
const emit = defineEmits<{ close: []; edit: []; delete: [] }>();

const closeButton = ref<HTMLButtonElement | null>(null);
const longDate = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } as const;

const rows = computed(() => {
  const e = props.entry;
  const start = new Date(e.startsAt);
  const endsLater = localDate(e.startsAt) !== localDate(e.endsAt);
  return [
    ['Agent Name', e.agentName],
    ['Ticket ID', e.ticketId],
    ['Subject', e.subject],
    ['Project Name', e.customerName],
    ['Customer/Company Name', e.companyName],
    ['Scheduled Date', fmt(start, longDate)],
    [
      'Scheduled Time',
      endsLater
        ? `${fmtTime(localTime(e.startsAt))} – ${fmt(new Date(e.endsAt), { month: 'short', day: 'numeric' })}, ${fmtTime(localTime(e.endsAt))}`
        : entryTimeRange(e),
    ],
    ['Invited Agents', e.attendees.map((a) => a.agentName).join(', ')],
    ['Description', e.description],
  ] as Array<[string, string]>;
});

const focusClose = () => nextTick(() => closeButton.value?.focus());
onMounted(focusClose);
watch(() => props.entry.id, focusClose);
</script>

<template>
  <aside class="panel" aria-label="Task details">
    <div class="panel__head">
      <h2>Task details</h2>
      <button ref="closeButton" class="icon-btn" type="button" aria-label="Close details panel" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </div>
    <div class="panel__body">
      <dl class="details">
        <div v-for="[label, value] in rows" :key="label">
          <dt>{{ label }}</dt>
          <dd :class="{ 'is-empty': !value }">{{ value || '—' }}</dd>
        </div>
      </dl>
      <p v-if="!canEdit" class="panel__note">Only {{ entry.agentName }} can edit or delete this task.</p>
    </div>
    <div class="panel__foot">
      <button v-if="canEdit" class="btn btn--outline-danger" type="button" @click="emit('delete')">Delete</button>
      <button class="btn btn--secondary" type="button" @click="emit('close')">Close</button>
      <button v-if="canEdit" class="btn btn--primary" type="button" @click="emit('edit')">Edit</button>
    </div>
  </aside>
</template>
