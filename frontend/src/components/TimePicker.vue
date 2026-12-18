<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue';
import { fmtTime } from '../utils/time';
import AppIcon from './AppIcon.vue';

export interface PickerItem {
  value: string;
  label: string;
  hint?: string;
}

const props = defineProps<{ modelValue: string; items: PickerItem[]; label: string; id: string; invalid?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const button = ref<HTMLButtonElement | null>(null);
const list = ref<HTMLUListElement | null>(null);
const open = ref(false);
const active = ref(-1);
const listStyle = ref<Record<string, string>>({});

// Compact dropdown: fixed position so the scrolling form never clips it; flips up near the bottom edge
function position() {
  if (!button.value || !list.value) return;
  const r = button.value.getBoundingClientRect();
  const width = Math.max(r.width, 176);
  const h = list.value.offsetHeight;
  const below = r.bottom + 4;
  const flipUp = below + h > window.innerHeight - 8 && r.top - 4 - h > 8;
  listStyle.value = {
    width: `${width}px`,
    left: `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`,
    top: `${flipUp ? r.top - 4 - h : below}px`,
  };
}

const onOutside = (e: MouseEvent) => {
  const target = e.target as Node;
  if (!button.value?.contains(target) && !list.value?.contains(target)) close();
};
const onScroll = (e: Event) => {
  if (!list.value?.contains(e.target as Node)) close();
};

async function openList() {
  if (!props.items.length) return;
  open.value = true;
  const selected = props.items.findIndex((it) => it.value === props.modelValue);
  active.value = selected >= 0 ? selected : 0;
  document.addEventListener('mousedown', onOutside);
  window.addEventListener('resize', close);
  window.addEventListener('scroll', onScroll, true);
  await nextTick();
  position();
  const li = list.value?.children[active.value] as HTMLElement | undefined;
  if (list.value && li && selected >= 0) {
    list.value.scrollTop = Math.max(0, li.offsetTop - list.value.clientHeight / 2 + li.offsetHeight / 2);
  }
}

function close() {
  if (!open.value) return;
  open.value = false;
  document.removeEventListener('mousedown', onOutside);
  window.removeEventListener('resize', close);
  window.removeEventListener('scroll', onScroll, true);
}

onBeforeUnmount(close);

function keepActiveVisible() {
  const el = list.value;
  const li = el?.children[active.value] as HTMLElement | undefined;
  if (!el || !li) return;
  const bottom = li.offsetTop + li.offsetHeight;
  if (li.offsetTop < el.scrollTop) el.scrollTop = Math.max(0, li.offsetTop - 4);
  else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight + 4;
}

function move(index: number) {
  active.value = Math.min(Math.max(index, 0), props.items.length - 1);
  nextTick(keepActiveVisible);
}

function choose(index: number) {
  const item = props.items[index];
  if (!item) return;
  emit('update:modelValue', item.value);
  close();
  button.value?.focus();
}

function onKeydown(e: KeyboardEvent) {
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      void openList();
    }
    return;
  }
  if (e.key === 'ArrowDown') { e.preventDefault(); move(active.value + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(active.value - 1); }
  else if (e.key === 'Home') { e.preventDefault(); move(0); }
  else if (e.key === 'End') { e.preventDefault(); move(props.items.length - 1); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active.value); }
  else if (e.key === 'Escape') { e.stopPropagation(); close(); } // closes the list, not the form
  else if (e.key === 'Tab') close();
}

defineExpose({ focus: () => button.value?.focus() });
</script>

<template>
  <div class="tp">
    <button
      :id="id"
      ref="button"
      type="button"
      class="tp__btn"
      :class="{ 'is-invalid': invalid, 'is-placeholder': !modelValue }"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="`${id}-list`"
      :aria-label="label"
      :aria-invalid="invalid ? 'true' : undefined"
      :aria-activedescendant="open && active >= 0 ? `${id}-opt-${active}` : undefined"
      @click="open ? close() : openList()"
      @keydown="onKeydown"
    >
      <span class="tp__value">{{ modelValue ? fmtTime(modelValue) : '--:--' }}</span>
      <AppIcon name="down" />
    </button>
    <ul
      v-if="open"
      :id="`${id}-list`"
      ref="list"
      class="tp__list"
      role="listbox"
      :aria-label="label"
      :style="listStyle"
      @mousedown.prevent
    >
      <li
        v-for="(item, i) in items"
        :id="`${id}-opt-${i}`"
        :key="item.value"
        class="tp__item"
        :class="{ 'is-active': i === active }"
        role="option"
        :aria-selected="item.value === modelValue"
        @click="choose(i)"
        @mouseover="active = i"
      >
        <span>{{ item.label }}</span>
        <span v-if="item.hint" class="tp__dur">{{ item.hint }}</span>
      </li>
    </ul>
  </div>
</template>
