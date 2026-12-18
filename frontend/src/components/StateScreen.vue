<script setup lang="ts">
import AppIcon from './AppIcon.vue';

defineProps<{ title: string; message: string; retry?: boolean }>();
const emit = defineEmits<{ retry: [] }>();
</script>

<template>
  <main class="state">
    <div class="state__card">
      <div class="state__logo"><AppIcon name="calendar" /></div>
      <h1>{{ title }}</h1>
      <p>{{ message }}</p>
      <button v-if="retry" class="btn btn--primary" type="button" @click="emit('retry')">Try again</button>
    </div>
  </main>
</template>
