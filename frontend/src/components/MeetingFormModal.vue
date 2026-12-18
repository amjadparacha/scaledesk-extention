<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { getTicketSubject } from '../api/entries';
import { useAgents } from '../composables/useAgents';
import { AgentRef, Entry, EntryInput } from '../types';
import { dateKey, localDate, localTime, toIso } from '../utils/date';
import { dateIsPast, isValidTicketId, normalizeTicketId, sanitizeTicketId, startIsPast } from '../utils/rules';
import { LAST_SLOT_MIN, TIME_STEP_MIN, defaultEnd, formatDuration, fmtTime, timeSlots, toHHMM, toMin } from '../utils/time';
import AgentPicker from './AgentPicker.vue';
import AppIcon from './AppIcon.vue';
import TimePicker, { PickerItem } from './TimePicker.vue';

const props = defineProps<{
  entry: Entry | null; // null = new task
  prefill?: { date: string; time: string };
  agentName: string;
  agentId: number; // the signed-in agent, who cannot invite themselves
  saving: boolean;
  serverErrors: string[];
}>();
const emit = defineEmits<{ save: [input: EntryInput]; close: [] }>();

const TEXT_FIELDS = [
  { key: 'ticketId', label: 'Ticket ID', max: 10 },
  { key: 'subject', label: 'Subject', max: 200 },
  { key: 'customerName', label: 'Project Name', max: 200 },
  { key: 'companyName', label: 'Customer/Company Name', max: 200 },
] as const;
type FieldKey = (typeof TEXT_FIELDS)[number]['key'] | 'date';

// Editing: only date, time and description can change; the other fields are shown read-only
const isEdit = computed(() => props.entry !== null);
const original = props.entry ? { date: localDate(props.entry.startsAt), start: localTime(props.entry.startsAt) } : null;

// Current time, refreshed so that earlier start times drop out of the list while the form is open
const nowMs = ref(Date.now());
const clock = setInterval(() => (nowMs.value = Date.now()), 30_000);
const today = computed(() => dateKey(new Date(nowMs.value)));

/** An unchanged date and start of the task being edited may stay, even if they have passed. */
const keepsOriginal = (date: string, start: string) => !!original && date === original.date && start === original.start;

// A start earlier than now cannot be chosen (prefill from a click is dropped if it has passed)
const prefillStart =
  props.prefill?.time && props.prefill.date && !startIsPast(props.prefill.date, props.prefill.time, Date.now()) ? props.prefill.time : '';

const form = reactive({
  ticketId: props.entry?.ticketId ?? '',
  subject: props.entry?.subject ?? '',
  customerName: props.entry?.customerName ?? '',
  companyName: props.entry?.companyName ?? '',
  date: props.entry ? original!.date : props.prefill?.date ?? '',
  start: props.entry ? original!.start : prefillStart,
  end: props.entry ? localTime(props.entry.endsAt) : prefillStart ? defaultEnd(prefillStart) : '',
  description: props.entry?.description ?? '',
});

// Invited agents: the list comes from Chatwoot's agents of this account, through the calendar server
const { agents, state: agentsState, refresh: refreshAgents } = useAgents();
const initialInvited = props.entry?.attendees.map((a) => ({ id: a.agentId, name: a.agentName })) ?? [];
const invited = ref<AgentRef[]>([...initialInvited]);
const invitedChanged = () =>
  invited.value.length !== initialInvited.length || invited.value.some((a) => !initialInvited.some((i) => i.id === a.id));

const errors = reactive<Partial<Record<FieldKey, string>>>({});
const timeError = ref('');
const root = ref<HTMLElement | null>(null);
const startPicker = ref<InstanceType<typeof TimePicker> | null>(null);
const endPicker = ref<InstanceType<typeof TimePicker> | null>(null);

const startItems = computed<PickerItem[]>(() =>
  timeSlots(0, LAST_SLOT_MIN - TIME_STEP_MIN)
    .map((m) => toHHMM(m))
    // only today needs filtering; a past date is reported by the date field instead
    .filter((t) => form.date !== today.value || !startIsPast(form.date, t, nowMs.value) || keepsOriginal(form.date, t))
    .map((t) => ({ value: t, label: fmtTime(t) })),
);

// The end list only offers times after the chosen start, each with its duration
const endItems = computed<PickerItem[]>(() => {
  const start = form.start ? toMin(form.start) : null;
  return timeSlots(start === null ? 0 : start + TIME_STEP_MIN, LAST_SLOT_MIN).map((m) => ({
    value: toHHMM(m),
    label: fmtTime(toHHMM(m)),
    hint: start === null ? undefined : formatDuration(m - start),
  }));
});

// Moving the start past the end pushes the end forward
watch(
  () => form.start,
  (start) => {
    if (start && (!form.end || toMin(form.end) <= toMin(start))) form.end = defaultEnd(start);
    timeError.value = '';
  },
);
watch(() => form.end, () => (timeError.value = ''));

// Choosing today after a start that has already passed clears the start and end
watch(
  () => form.date,
  (date) => {
    if (date && form.start && startIsPast(date, form.start, Date.now()) && !keepsOriginal(date, form.start)) {
      form.start = '';
      form.end = '';
    }
  },
);

/* ---------- Ticket ID: whole numbers only, and the subject is filled in from Chatwoot ---------- */
let lookupTimer: ReturnType<typeof setTimeout> | undefined;
let lookupRun = 0; // newer lookups make older answers irrelevant
let subjectEdits = 0; // typing in Subject while a lookup runs wins over the answer
let lookedUp = '';

const onBeforeInput = (key: string, e: InputEvent) => {
  if (key === 'ticketId' && e.data && /\D/.test(e.data)) e.preventDefault(); // letters, symbols and "#" are not accepted
};

function onFieldInput(key: (typeof TEXT_FIELDS)[number]['key'], e: Event) {
  errors[key] = '';
  if (key === 'subject') subjectEdits++;
  if (key !== 'ticketId') return;
  const input = e.target as HTMLInputElement;
  form.ticketId = input.value = sanitizeTicketId(input.value); // also cleans pasted text
  clearTimeout(lookupTimer);
  lookupTimer = setTimeout(lookupSubject, 600);
}

async function lookupSubject() {
  clearTimeout(lookupTimer);
  const id = form.ticketId;
  if (isEdit.value || !isValidTicketId(id) || id === lookedUp) return;
  lookedUp = id;
  const run = ++lookupRun;
  const editsBefore = subjectEdits;
  try {
    const subject = await getTicketSubject(normalizeTicketId(id));
    if (run !== lookupRun || editsBefore !== subjectEdits || form.ticketId !== id) return;
    form.subject = subject; // blank when the ticket has no mail subject
    errors.subject = '';
  } catch {
    lookedUp = ''; // leave the Subject as it is; the agent can type one
  }
}

onBeforeUnmount(() => {
  clearTimeout(lookupTimer);
  clearInterval(clock);
});

/* ---------- Validation and saving ---------- */
function validate(): boolean {
  const focusers: Array<() => void> = []; // the first failing field gets the focus
  const fail = (focus: () => void) => focusers.push(focus);
  const now = Date.now();

  for (const { key, label } of TEXT_FIELDS) {
    if (isEdit.value) {
      errors[key] = ''; // read-only: keeps its saved value
      continue;
    }
    const value = form[key].trim();
    let message = value ? '' : `${label} is required.`;
    if (key === 'ticketId' && value && !isValidTicketId(value)) message = 'Ticket ID must be a whole number.';
    errors[key] = message;
    if (message) fail(() => document.getElementById(`f-${key}`)?.focus());
  }

  const dateChanged = !original || form.date !== original.date;
  if (!form.date) errors.date = 'Date is required.';
  else if (dateChanged && dateIsPast(form.date, now)) errors.date = 'Date cannot be in the past.';
  else errors.date = '';
  if (errors.date) fail(() => document.getElementById('f-date')?.focus());

  if (!form.start || !form.end) timeError.value = 'Start and end time are required.';
  else if (toMin(form.end) <= toMin(form.start)) timeError.value = 'End time must be after the start time.';
  else if (form.date && !errors.date && !keepsOriginal(form.date, form.start) && startIsPast(form.date, form.start, now)) {
    timeError.value = 'Start time cannot be earlier than the current time.';
  } else timeError.value = '';
  if (timeError.value) fail(() => (form.start ? endPicker.value : startPicker.value)?.focus());

  focusers[0]?.();
  return focusers.length === 0;
}

function submit() {
  if (props.saving || !validate()) return;
  emit('save', {
    ticketId: isEdit.value ? form.ticketId : normalizeTicketId(form.ticketId.trim()),
    subject: form.subject.trim(),
    customerName: form.customerName.trim(),
    companyName: form.companyName.trim(),
    description: form.description.trim(),
    startsAt: toIso(form.date, form.start),
    endsAt: toIso(form.date, form.end),
    // an edit only sends the invitations when they were changed
    attendees: !isEdit.value || invitedChanged() ? invited.value.map((a) => a.id) : undefined,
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

// Editing starts on the first field that can change
onMounted(() => {
  void refreshAgents();
  document.getElementById(isEdit.value ? 'f-date' : 'f-ticketId')?.focus();
});
</script>

<template>
  <div ref="root" class="modal" @keydown="onKeydown">
    <div class="modal__backdrop" @click="!saving && emit('close')"></div>
    <form
      class="modal__dialog modal__dialog--wide"
      role="dialog"
      aria-modal="true"
      aria-labelledby="taskModalTitle"
      novalidate
      @submit.prevent="submit"
    >
      <div class="modal__head">
        <h2 id="taskModalTitle">{{ entry ? 'Edit Task' : 'New Task' }}</h2>
        <button class="icon-btn" type="button" aria-label="Close form" :disabled="saving" @click="emit('close')">
          <AppIcon name="close" />
        </button>
      </div>

      <div class="modal__body">
        <div v-if="serverErrors.length" class="banner banner--form" role="alert">
          <span>{{ serverErrors.join(' ') }}</span>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="f-agent">Agent Name</label>
            <input id="f-agent" type="text" readonly :value="entry?.agentName ?? agentName" />
          </div>
          <div class="field">
            <label for="f-invite">Invite Agent</label>
            <AgentPicker
              v-model="invited"
              input-id="f-invite"
              :agents="agents"
              :state="agentsState"
              :exclude="[agentId]"
              @retry="refreshAgents"
            />
          </div>
        </div>

        <div v-for="f in TEXT_FIELDS" :key="f.key" class="field">
          <label :for="`f-${f.key}`">
            {{ f.label }} <span v-if="!isEdit" class="field__req" aria-hidden="true">*</span>
          </label>
          <input
            :id="`f-${f.key}`"
            v-model="form[f.key]"
            type="text"
            autocomplete="off"
            :required="!isEdit"
            :readonly="isEdit"
            :maxlength="f.max"
            :inputmode="f.key === 'ticketId' ? 'numeric' : undefined"
            :class="{ 'is-invalid': errors[f.key] }"
            :aria-invalid="errors[f.key] ? 'true' : undefined"
            :aria-describedby="`f-${f.key}-error`"
            @beforeinput="onBeforeInput(f.key, $event as InputEvent)"
            @input="onFieldInput(f.key, $event)"
            @blur="f.key === 'ticketId' && lookupSubject()"
          />
          <p :id="`f-${f.key}-error`" class="field__error" role="alert">{{ errors[f.key] }}</p>
        </div>

        <div class="field">
          <label for="f-date">Date <span class="field__req" aria-hidden="true">*</span></label>
          <input
            id="f-date"
            v-model="form.date"
            type="date"
            required
            :min="today"
            :class="{ 'is-invalid': errors.date }"
            :aria-invalid="errors.date ? 'true' : undefined"
            aria-describedby="f-date-error"
            @input="errors.date = ''"
          />
          <p id="f-date-error" class="field__error" role="alert">{{ errors.date }}</p>
        </div>

        <div class="field">
          <div class="time-range" role="group" aria-label="Time" aria-describedby="f-time-error">
            <TimePicker id="f-start" ref="startPicker" v-model="form.start" :items="startItems" label="Start time" :invalid="!!timeError" />
            <span class="time-range__sep" aria-hidden="true">-</span>
            <TimePicker id="f-end" ref="endPicker" v-model="form.end" :items="endItems" label="End time" :invalid="!!timeError" />
          </div>
          <p id="f-time-error" class="field__error" role="alert">{{ timeError }}</p>
        </div>

        <div class="field">
          <label for="f-description">Description</label>
          <textarea id="f-description" v-model="form.description" rows="3" maxlength="5000"></textarea>
        </div>
      </div>

      <div class="modal__foot">
        <button class="btn btn--secondary" type="button" :disabled="saving" @click="emit('close')">Cancel</button>
        <button class="btn btn--primary" type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save' }}</button>
      </div>
    </form>
  </div>
</template>
