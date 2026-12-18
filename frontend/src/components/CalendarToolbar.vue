<script setup lang="ts">
import { ViewName } from '../types';
import AppIcon from './AppIcon.vue';

defineProps<{ title: string; view: ViewName; sidebarOpen: boolean }>();
const emit = defineEmits<{
  toggleSidebar: [];
  today: [];
  prev: [];
  next: [];
  view: [view: ViewName];
  create: [];
}>();

const VIEWS: Array<{ id: ViewName; label: string }> = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
];
</script>

<template>
  <header class="toolbar">
    <button
      class="icon-btn toolbar__toggle"
      type="button"
      aria-label="Toggle sidebar"
      aria-controls="sidebar"
      :aria-expanded="sidebarOpen"
      @click="emit('toggleSidebar')"
    >
      <AppIcon name="menu" />
    </button>

    <div class="nav-group" role="group" aria-label="Calendar navigation">
      <button class="btn btn--secondary" type="button" @click="emit('today')">Today</button>
      <button class="icon-btn icon-btn--bordered" type="button" aria-label="Previous" @click="emit('prev')">
        <AppIcon name="left" />
      </button>
      <button class="icon-btn icon-btn--bordered" type="button" aria-label="Next" @click="emit('next')">
        <AppIcon name="right" />
      </button>
    </div>

    <h1 class="toolbar__title" aria-live="polite">{{ title }}</h1>

    <span class="toolbar__spacer"></span>
    <span class="toolbar__break"></span>

    <div class="segmented" role="group" aria-label="Calendar view">
      <button v-for="v in VIEWS" :key="v.id" type="button" :aria-pressed="view === v.id" @click="emit('view', v.id)">
        {{ v.label }}
      </button>
    </div>

    <button id="newMeeting" class="btn btn--primary toolbar__new" type="button" @click="emit('create')">
      <AppIcon name="plus" />
      <span>New<span class="hide-xs"> Task</span></span>
    </button>
  </header>
</template>
