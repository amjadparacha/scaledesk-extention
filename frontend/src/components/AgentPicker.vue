<script setup lang="ts">
import { computed, ref } from 'vue';
import { AgentsState } from '../composables/useAgents';
import { AgentRef } from '../types';
import AppIcon from './AppIcon.vue';

// Search box that adds agents of the account as removable chips. Used for inviting agents to a task
// and for choosing who is on holiday.
const props = defineProps<{
  modelValue: AgentRef[];
  agents: AgentRef[];
  state: AgentsState;
  inputId: string;
  placeholder?: string;
  exclude?: number[]; // agents that cannot be chosen (for example the person inviting)
  invalid?: boolean;
  describedBy?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [agents: AgentRef[]]; retry: [] }>();

const query = ref('');
const open = ref(false);
const active = ref(0);
const listId = `${props.inputId}-list`;

const options = computed(() => {
  const taken = new Set([...props.modelValue.map((a) => a.id), ...(props.exclude ?? [])]);
  const q = query.value.trim().toLowerCase();
  return props.agents.filter((a) => !taken.has(a.id) && (!q || a.name.toLowerCase().includes(q)));
});

const message = computed(() => {
  if (props.state === 'loading' && !props.agents.length) return 'Loading agents…';
  if (props.state === 'error' && !props.agents.length) return 'Could not load the agents.';
  return options.value.length ? '' : query.value.trim() ? 'No agents found' : 'No more agents to add';
});

const show = () => {
  open.value = true;
  active.value = 0;
};

function add(agent: AgentRef) {
  emit('update:modelValue', [...props.modelValue, agent]);
  query.value = '';
  active.value = 0;
}

const remove = (id: number) =>
  emit('update:modelValue', props.modelValue.filter((a) => a.id !== id));

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!open.value) return show();
    const count = options.value.length;
    if (count) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
  } else if (e.key === 'Enter') {
    e.preventDefault(); // never submits the form
    const choice = options.value[active.value];
    if (open.value && choice) add(choice);
  } else if (e.key === 'Escape' && open.value) {
    e.stopPropagation(); // closes the list first, not the whole form
    open.value = false;
  }
}

const onInput = () => {
  open.value = true;
  active.value = 0;
};
</script>

<template>
  <div class="picker">
    <ul v-if="modelValue.length" class="picker__chips" aria-label="Selected agents">
      <li v-for="a in modelValue" :key="a.id" class="picker__chip">
        <span>{{ a.name }}</span>
        <button type="button" :aria-label="`Remove ${a.name}`" @click="remove(a.id)"><AppIcon name="close" /></button>
      </li>
    </ul>
    <input
      :id="inputId"
      v-model="query"
      type="text"
      role="combobox"
      autocomplete="off"
      :placeholder="placeholder ?? 'Search agents'"
      :class="{ 'is-invalid': invalid }"
      :aria-invalid="invalid ? 'true' : undefined"
      :aria-describedby="describedBy"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open && options[active] ? `${inputId}-opt-${options[active].id}` : undefined"
      @focus="show"
      @click="show"
      @input="onInput"
      @keydown="onKeydown"
      @blur="open = false"
    />
    <div v-show="open" class="picker__panel">
      <ul :id="listId" class="picker__list" role="listbox" aria-label="Agents">
        <li
          v-for="(a, i) in options"
          :id="`${inputId}-opt-${a.id}`"
          :key="a.id"
          role="option"
          class="picker__option"
          :class="{ 'is-active': i === active }"
          :aria-selected="i === active"
          @mousedown.prevent="add(a)"
          @mousemove="active = i"
        >
          {{ a.name }}
        </li>
      </ul>
      <p v-if="message" class="picker__empty">
        {{ message }}
        <button v-if="state === 'error' && !agents.length" type="button" class="picker__retry" @mousedown.prevent="emit('retry')">Retry</button>
      </p>
    </div>
  </div>
</template>
