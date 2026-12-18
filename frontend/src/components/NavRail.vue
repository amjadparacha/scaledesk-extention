<script setup lang="ts">
import AppIcon from './AppIcon.vue';
</script>

<template>
  <nav class="rail" aria-label="Main navigation">
    <div class="rail__logo" aria-label="Support Calendar"><AppIcon name="calendar" /></div>
    <button class="rail__item is-active" type="button" aria-current="page" title="Calendar">
      <AppIcon name="calendar" />
      <span>Calendar</span>
    </button>
  </nav>
</template>
