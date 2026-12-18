import { ref } from 'vue';
import { listAgents } from '../api/agents';
import { AgentRef } from '../types';

export type AgentsState = 'idle' | 'loading' | 'ready' | 'error';

// One list for the whole page; forms refresh it when they open
const agents = ref<AgentRef[]>([]);
const state = ref<AgentsState>('idle');
let run = 0;

export function useAgents() {
  async function refresh() {
    const id = ++run;
    if (state.value !== 'ready') state.value = 'loading'; // keep showing the old list while refreshing
    try {
      const list = await listAgents();
      if (id !== run) return;
      agents.value = list;
      state.value = 'ready';
    } catch {
      if (id !== run) return;
      if (state.value !== 'ready') state.value = 'error';
    }
  }
  return { agents, state, refresh };
}
