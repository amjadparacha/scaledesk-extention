import { AgentRef } from '../types';
import { request } from './client';

/** The agents of the signed-in agent's account. */
export const listAgents = () => request<AgentRef[]>('GET', '/api/agents');
