<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { Holiday } from '../types';
import { holidayDates } from '../utils/entry';
import AppIcon from './AppIcon.vue';

const props = defineProps<{ holiday: Holiday }>();
const emit = defineEmits<{ close: []; edit: []; delete: [] }>();

const closeButton = ref<HTMLButtonElement | null>(null);

const rows = computed(() => {
  const h = props.holiday;
  return [
    ['Holiday Name', h.name],
    ['Dates', holidayDates(h)],
    ['Agents on Holiday', h.agents.map((a) => a.agentName).join(', ')],
    ['Added By', h.createdByName],
  ] as Array<[string, string]>;
});

const focusClose = () => nextTick(() => closeButton.value?.focus());
onMounted(focusClose);
watch(() => props.holiday.id, focusClose);
</script>

<template>
  <aside class="panel" aria-label="Holiday details">
    <div class="panel__head">
      <h2>Holiday details</h2>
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
    </div>
    <div class="panel__foot">
      <button class="btn btn--outline-danger" type="button" @click="emit('delete')">Delete</button>
      <button class="btn btn--secondary" type="button" @click="emit('close')">Close</button>
      <button class="btn btn--primary" type="button" @click="emit('edit')">Edit</button>
    </div>
  </aside>
</template>
