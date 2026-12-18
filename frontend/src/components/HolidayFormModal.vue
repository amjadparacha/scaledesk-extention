<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useAgents } from '../composables/useAgents';
import { AgentRef, Holiday, HolidayInput } from '../types';
import { dateKey } from '../utils/date';
import AgentPicker from './AgentPicker.vue';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  holiday: Holiday | null; // null = new holiday calendar
  saving: boolean;
  serverErrors: string[];
}>();
const emit = defineEmits<{ save: [input: HolidayInput]; close: [] }>();

const { agents, state, refresh } = useAgents();
onMounted(() => {
  void refresh();
  document.getElementById('h-name')?.focus();
});

const today = dateKey(new Date());
const isEdit = computed(() => props.holiday !== null);

const form = reactive({
  name: props.holiday?.name ?? '',
  startDate: props.holiday?.startDate ?? '',
  endDate: props.holiday?.endDate ?? '',
});
const selected = ref<AgentRef[]>(props.holiday?.agents.map((a) => ({ id: a.agentId, name: a.agentName })) ?? []);
const errors = reactive({ name: '', startDate: '', endDate: '', agents: '' });
const root = ref<HTMLElement | null>(null);

// Choosing a start after the end moves the end along
const onStart = () => {
  errors.startDate = '';
  if (form.startDate && (!form.endDate || form.endDate < form.startDate)) form.endDate = form.startDate;
};

function validate(): boolean {
  const focusers: string[] = [];
  errors.name = form.name.trim() ? '' : 'Holiday name is required.';
  if (errors.name) focusers.push('h-name');

  const startChanged = !props.holiday || form.startDate !== props.holiday.startDate;
  if (!form.startDate) errors.startDate = 'Start date is required.';
  else if (startChanged && form.startDate < today) errors.startDate = 'Start date cannot be in the past.';
  else errors.startDate = '';
  if (errors.startDate) focusers.push('h-start');

  if (!form.endDate) errors.endDate = 'End date is required.';
  else if (form.startDate && form.endDate < form.startDate) errors.endDate = 'End date cannot be before the start date.';
  else errors.endDate = '';
  if (errors.endDate) focusers.push('h-end');

  errors.agents = selected.value.length ? '' : 'Select at least one agent.';
  if (errors.agents) focusers.push('h-agents');

  if (focusers.length) document.getElementById(focusers[0])?.focus();
  return focusers.length === 0;
}

function submit() {
  if (props.saving || !validate()) return;
  emit('save', {
    name: form.name.trim(),
    startDate: form.startDate,
    endDate: form.endDate,
    agents: selected.value.map((a) => a.id),
  });
}

// Keep keyboard focus inside the open form
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Tab' || !root.value) return;
  const focusable = [...root.value.querySelectorAll<HTMLElement>('button, input, select, textarea')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length,
  );
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
</script>

<template>
  <div ref="root" class="modal" @keydown="onKeydown">
    <div class="modal__backdrop" @click="!saving && emit('close')"></div>
    <form class="modal__dialog modal__dialog--wide" role="dialog" aria-modal="true" aria-labelledby="holidayModalTitle" novalidate @submit.prevent="submit">
      <div class="modal__head">
        <h2 id="holidayModalTitle">{{ isEdit ? 'Edit Holiday Calendar' : 'Add Holiday Calendar' }}</h2>
        <button class="icon-btn" type="button" aria-label="Close form" :disabled="saving" @click="emit('close')">
          <AppIcon name="close" />
        </button>
      </div>

      <div class="modal__body">
        <div v-if="serverErrors.length" class="banner banner--form" role="alert">
          <span>{{ serverErrors.join(' ') }}</span>
        </div>

        <div class="field">
          <label for="h-name">Holiday Name <span class="field__req" aria-hidden="true">*</span></label>
          <input
            id="h-name"
            v-model="form.name"
            type="text"
            autocomplete="off"
            maxlength="200"
            required
            :class="{ 'is-invalid': errors.name }"
            :aria-invalid="errors.name ? 'true' : undefined"
            aria-describedby="h-name-error"
            @input="errors.name = ''"
          />
          <p id="h-name-error" class="field__error" role="alert">{{ errors.name }}</p>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="h-start">From <span class="field__req" aria-hidden="true">*</span></label>
            <input
              id="h-start"
              v-model="form.startDate"
              type="date"
              required
              :min="isEdit && holiday && holiday.startDate < today ? holiday.startDate : today"
              :class="{ 'is-invalid': errors.startDate }"
              :aria-invalid="errors.startDate ? 'true' : undefined"
              aria-describedby="h-start-error"
              @input="onStart"
            />
            <p id="h-start-error" class="field__error" role="alert">{{ errors.startDate }}</p>
          </div>
          <div class="field">
            <label for="h-end">To <span class="field__req" aria-hidden="true">*</span></label>
            <input
              id="h-end"
              v-model="form.endDate"
              type="date"
              required
              :min="form.startDate || today"
              :class="{ 'is-invalid': errors.endDate }"
              :aria-invalid="errors.endDate ? 'true' : undefined"
              aria-describedby="h-end-error"
              @input="errors.endDate = ''"
            />
            <p id="h-end-error" class="field__error" role="alert">{{ errors.endDate }}</p>
          </div>
        </div>

        <div class="field">
          <label for="h-agents">Agents on holiday <span class="field__req" aria-hidden="true">*</span></label>
          <AgentPicker
            v-model="selected"
            input-id="h-agents"
            :agents="agents"
            :state="state"
            :invalid="!!errors.agents"
            described-by="h-agents-error"
            @update:model-value="errors.agents = ''"
            @retry="refresh"
          />
          <p id="h-agents-error" class="field__error" role="alert">{{ errors.agents }}</p>
        </div>
      </div>

      <div class="modal__foot">
        <button class="btn btn--secondary" type="button" :disabled="saving" @click="emit('close')">Cancel</button>
        <button class="btn btn--primary" type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save' }}</button>
      </div>
    </form>
  </div>
</template>
