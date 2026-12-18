<script setup lang="ts">
import { onMounted, ref } from 'vue';

defineProps<{ title: string; message: string; confirmLabel: string; busy: boolean; error: string }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();

const cancelButton = ref<HTMLButtonElement | null>(null);
const confirmButton = ref<HTMLButtonElement | null>(null);

onMounted(() => cancelButton.value?.focus()); // safest default for a destructive action

// Keep focus on the two dialog buttons
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  (document.activeElement === cancelButton.value ? confirmButton.value : cancelButton.value)?.focus();
}
</script>

<template>
  <div class="modal" @keydown="onKeydown">
    <div class="modal__backdrop" @click="!busy && emit('cancel')"></div>
    <div
      class="modal__dialog modal__dialog--sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirmTitle"
      aria-describedby="confirmMessage"
    >
      <div class="modal__head"><h2 id="confirmTitle">{{ title }}</h2></div>
      <div class="modal__body">
        <p id="confirmMessage" class="confirm__text">{{ message }}</p>
        <p v-if="error" class="confirm__error" role="alert">{{ error }}</p>
      </div>
      <div class="modal__foot">
        <button ref="cancelButton" class="btn btn--secondary" type="button" :disabled="busy" @click="emit('cancel')">Cancel</button>
        <button ref="confirmButton" class="btn btn--danger" type="button" :disabled="busy" @click="emit('confirm')">
          {{ busy ? 'Deleting…' : confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
