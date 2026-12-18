<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ApiError } from './api/client';
import CalendarToolbar from './components/CalendarToolbar.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import HolidayDetailsPanel from './components/HolidayDetailsPanel.vue';
import HolidayFormModal from './components/HolidayFormModal.vue';
import MeetingDetailsPanel from './components/MeetingDetailsPanel.vue';
import MeetingFormModal from './components/MeetingFormModal.vue';
import MonthView from './components/MonthView.vue';
import NavRail from './components/NavRail.vue';
import SidebarPanel from './components/SidebarPanel.vue';
import StateScreen from './components/StateScreen.vue';
import TimeGridView from './components/TimeGridView.vue';
import { useCalendar } from './composables/useCalendar';
import { useEntries } from './composables/useEntries';
import { useHolidays } from './composables/useHolidays';
import { agent, errorMessage, retrySession, startSession, status } from './composables/useSession';
import type { Entry, EntryInput, Holiday, HolidayInput, ViewName } from './types';
import { addDays, parseKey } from './utils/date';

startSession();

const calendar = useCalendar();
const { entries, byDate, loadError, load, create, update, remove } = useEntries();
const holidayData = useHolidays();
const { today, now, view, date, mini, title, weekDays, miniRange, loadRange } = calendar;

const agentId = computed(() => agent.value?.id ?? 0);

/* ---------- Data loading ---------- */
function reload() {
  if (status.value !== 'ready') return;
  void load(loadRange.value.from, loadRange.value.to);
  void holidayData.load(loadRange.value.from, loadRange.value.to);
}
watch([() => status.value, () => loadRange.value.from.getTime(), () => loadRange.value.to.getTime()], reload, { immediate: true });

// Holidays can be hidden from the calendar; the sidebar toggle controls it
const showHolidays = ref(true);
const holidaysByDate = computed(() => (showHolidays.value ? holidayData.byDate.value : new Map<string, Holiday[]>()));
const loadFailure = computed(() => loadError.value || holidayData.loadError.value);

const datesWithEntries = computed(() => new Set(byDate.value.keys()));

watch(title, (t) => (document.title = `${t} · Support Calendar`), { immediate: true });

/* ---------- Sidebar ---------- */
const overlayMq = window.matchMedia('(max-width: 1023px)');
const sidebarOpen = ref(!overlayMq.matches);
const onBreakpoint = () => (sidebarOpen.value = !overlayMq.matches); // desktop open, tablet/mobile collapsed
overlayMq.addEventListener('change', onBreakpoint);
onBeforeUnmount(() => overlayMq.removeEventListener('change', onBreakpoint));

const closeSidebarIfOverlay = () => {
  if (overlayMq.matches) sidebarOpen.value = false;
};
const pickDate = (d: Date) => {
  calendar.setDate(d);
  closeSidebarIfOverlay();
};
const quick = (offset: number) => pickDate(addDays(today.value, offset));

/* ---------- Details panel ---------- */
const selected = ref<Entry | null>(null);
const selectedHoliday = ref<Holiday | null>(null);
let panelOpener: HTMLElement | null = null;

// Keep the open panel in step with fresh data
watch(entries, (list) => {
  if (!selected.value) return;
  const fresh = list.find((e) => e.id === selected.value?.id);
  if (fresh) selected.value = fresh;
});

function openDetails(entry: Entry, opener: HTMLElement) {
  selectedHoliday.value = null;
  selected.value = entry;
  panelOpener = opener;
}

watch(holidayData.holidays, (list) => {
  if (!selectedHoliday.value) return;
  selectedHoliday.value = list.find((h) => h.id === selectedHoliday.value?.id) ?? selectedHoliday.value;
});

function openHolidayDetails(holiday: Holiday, opener: HTMLElement) {
  selected.value = null;
  selectedHoliday.value = holiday;
  panelOpener = opener;
}

function closeHolidayDetails() {
  selectedHoliday.value = null;
  if (panelOpener?.isConnected) panelOpener.focus();
  panelOpener = null;
}

function closeDetails() {
  selected.value = null;
  if (panelOpener?.isConnected) panelOpener.focus();
  panelOpener = null;
}

/* ---------- Form ---------- */
const form = ref<{ entry: Entry | null; prefill?: { date: string; time: string } } | null>(null);
const saving = ref(false);
const serverErrors = ref<string[]>([]);
let formOpener: HTMLElement | null = null;

function openForm(entry: Entry | null, prefill?: { date: string; time: string }) {
  formOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  serverErrors.value = [];
  form.value = { entry, prefill };
}

// Clicking an empty spot: the slot's date (and time in week/day)
const createAt = (slot: { date: string; time?: string }) => openForm(null, { date: slot.date, time: slot.time ?? '' });

function closeForm() {
  if (!form.value || saving.value) return;
  form.value = null;
  const target = formOpener?.isConnected && formOpener.getClientRects().length ? formOpener : document.getElementById('newMeeting');
  target?.focus();
}

async function save(input: EntryInput) {
  if (!form.value) return;
  saving.value = true;
  serverErrors.value = [];
  try {
    const saved = form.value.entry ? await update(form.value.entry.id, input) : await create(input);
    if (selected.value?.id === saved.id) selected.value = saved;
    saving.value = false;
    closeForm();
    calendar.setDate(new Date(saved.startsAt)); // jump to the entry's date so it is visible
  } catch (error) {
    serverErrors.value = error instanceof ApiError ? error.messages : ['Could not save the task.'];
  } finally {
    saving.value = false;
  }
}

/* ---------- Delete ---------- */
const confirming = ref(false);
const deleting = ref(false);
const deleteError = ref('');

async function confirmDelete() {
  if (!selected.value) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await remove(selected.value.id);
    confirming.value = false;
    selected.value = null;
    panelOpener = null;
    await nextTick();
    document.getElementById('newMeeting')?.focus();
  } catch (error) {
    deleteError.value = error instanceof ApiError ? error.messages.join(' ') : 'Could not delete the task.';
  } finally {
    deleting.value = false;
  }
}

function cancelDelete() {
  if (deleting.value) return;
  confirming.value = false;
  nextTick(() => (document.querySelector('.panel .btn--outline-danger') as HTMLElement | null)?.focus());
}

/* ---------- Holiday form and delete ---------- */
const holidayForm = ref<{ holiday: Holiday | null } | null>(null);
const holidaySaving = ref(false);
const holidayErrors = ref<string[]>([]);
let holidayOpener: HTMLElement | null = null;

function openHolidayForm(holiday: Holiday | null) {
  holidayOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  holidayErrors.value = [];
  holidayForm.value = { holiday };
}

function closeHolidayForm() {
  if (!holidayForm.value || holidaySaving.value) return;
  holidayForm.value = null;
  if (holidayOpener?.isConnected && holidayOpener.getClientRects().length) holidayOpener.focus();
}

async function saveHoliday(input: HolidayInput) {
  if (!holidayForm.value) return;
  holidaySaving.value = true;
  holidayErrors.value = [];
  try {
    const current = holidayForm.value.holiday;
    const saved = current ? await holidayData.update(current.id, input) : await holidayData.create(input);
    if (selectedHoliday.value?.id === saved.id) selectedHoliday.value = saved;
    holidaySaving.value = false;
    closeHolidayForm();
    calendar.setDate(parseKey(saved.startDate)); // jump to the holiday so it is visible
  } catch (error) {
    holidayErrors.value = error instanceof ApiError ? error.messages : ['Could not save the holiday.'];
  } finally {
    holidaySaving.value = false;
  }
}

const confirmingHoliday = ref(false);
const deletingHoliday = ref(false);
const holidayDeleteError = ref('');

async function confirmDeleteHoliday() {
  if (!selectedHoliday.value) return;
  deletingHoliday.value = true;
  holidayDeleteError.value = '';
  try {
    await holidayData.remove(selectedHoliday.value.id);
    confirmingHoliday.value = false;
    selectedHoliday.value = null;
    panelOpener = null;
    await nextTick();
    document.getElementById('newMeeting')?.focus();
  } catch (error) {
    holidayDeleteError.value = error instanceof ApiError ? error.messages.join(' ') : 'Could not delete the holiday.';
  } finally {
    deletingHoliday.value = false;
  }
}

function cancelDeleteHoliday() {
  if (deletingHoliday.value) return;
  confirmingHoliday.value = false;
  nextTick(() => (document.querySelector('.panel .btn--outline-danger') as HTMLElement | null)?.focus());
}

/* ---------- Escape closes the top-most layer ---------- */
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (confirming.value) cancelDelete();
  else if (confirmingHoliday.value) cancelDeleteHoliday();
  else if (form.value) closeForm();
  else if (holidayForm.value) closeHolidayForm();
  else if (selected.value) closeDetails();
  else if (selectedHoliday.value) closeHolidayDetails();
  else if (overlayMq.matches && sidebarOpen.value) sidebarOpen.value = false;
}
onMounted(() => document.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));

const setView = (v: ViewName) => (view.value = v);
const openDay = (key: string) => calendar.openDay(key);
</script>

<template>
  <StateScreen
    v-if="status === 'connecting'"
    title="Connecting to Chatwoot…"
    message="Loading your session."
  />
  <StateScreen
    v-else-if="status === 'standalone'"
    title="Open the calendar from Chatwoot"
    message="This calendar signs you in through Chatwoot. Open it from the Chatwoot sidebar."
  />
  <StateScreen v-else-if="status === 'error'" title="Calendar unavailable" :message="errorMessage" retry @retry="retrySession" />

  <div v-else class="app" :class="{ 'sidebar-open': sidebarOpen }">
    <NavRail />
    <div class="scrim" @click="sidebarOpen = false"></div>

    <SidebarPanel
      :mini="mini"
      :selected="date"
      :today="today"
      :start="miniRange.start"
      :dates-with-entries="datesWithEntries"
      v-model:show-holidays="showHolidays"
      @close="sidebarOpen = false"
      @pick="pickDate"
      @shift="calendar.shiftMini"
      @quick="quick"
      @add-holiday="openHolidayForm(null)"
    />

    <main class="workspace">
      <CalendarToolbar
        :title="title"
        :view="view"
        :sidebar-open="sidebarOpen"
        @toggle-sidebar="sidebarOpen = !sidebarOpen"
        @today="calendar.setDate(today)"
        @prev="calendar.navigate(-1)"
        @next="calendar.navigate(1)"
        @view="setView"
        @create="openForm(null)"
      />

      <div v-if="loadFailure" class="banner" role="alert">
        <span>{{ loadFailure }}</span>
        <button class="btn btn--secondary" type="button" @click="reload">Retry</button>
      </div>

      <div class="calendar">
        <MonthView
          v-if="view === 'month'"
          :date="date"
          :today="today"
          :by-date="byDate"
          :holidays-by-date="holidaysByDate"
          :agent-id="agentId"
          @open="openDetails"
          @open-holiday="openHolidayDetails"
          @goto="openDay"
          @create="(d) => createAt({ date: d })"
        />
        <TimeGridView
          v-else
          :days="view === 'week' ? weekDays : [date]"
          :today="today"
          :now="now"
          :by-date="byDate"
          :holidays-by-date="holidaysByDate"
          :agent-id="agentId"
          @open="openDetails"
          @open-holiday="openHolidayDetails"
          @goto="openDay"
          @create="createAt"
        />
      </div>
    </main>

    <MeetingDetailsPanel
      v-if="selected"
      :entry="selected"
      :can-edit="selected.agentId === agentId"
      @close="closeDetails"
      @edit="openForm(selected, undefined)"
      @delete="deleteError = ''; confirming = true"
    />

    <HolidayDetailsPanel
      v-if="selectedHoliday"
      :holiday="selectedHoliday"
      @close="closeHolidayDetails"
      @edit="openHolidayForm(selectedHoliday)"
      @delete="holidayDeleteError = ''; confirmingHoliday = true"
    />

    <MeetingFormModal
      v-if="form"
      :entry="form.entry"
      :prefill="form.prefill"
      :agent-name="agent?.name ?? ''"
      :agent-id="agentId"
      :saving="saving"
      :server-errors="serverErrors"
      @save="save"
      @close="closeForm"
    />

    <HolidayFormModal
      v-if="holidayForm"
      :holiday="holidayForm.holiday"
      :saving="holidaySaving"
      :server-errors="holidayErrors"
      @save="saveHoliday"
      @close="closeHolidayForm"
    />

    <ConfirmDialog
      v-if="confirmingHoliday"
      title="Delete Holiday"
      message="Are you sure you want to delete this holiday?"
      confirm-label="Confirm"
      :busy="deletingHoliday"
      :error="holidayDeleteError"
      @confirm="confirmDeleteHoliday"
      @cancel="cancelDeleteHoliday"
    />

    <ConfirmDialog
      v-if="confirming"
      title="Delete Task"
      message="Are you sure you want to delete this task?"
      confirm-label="Confirm"
      :busy="deleting"
      :error="deleteError"
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />
  </div>
</template>
