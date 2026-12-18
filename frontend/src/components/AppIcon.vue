<script setup lang="ts">
// Static, trusted icon shapes (24x24 grid)
const SHAPES = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  collapse: '<path d="M11 6l-6 6 6 6M19 6l-6 6 6 6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
} as const;

defineProps<{ name: keyof typeof SHAPES }>();
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" v-html="SHAPES[name]" />
</template>
