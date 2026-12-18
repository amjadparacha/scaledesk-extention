import { ref } from 'vue';
import type { Agent } from '../types';
import { ApiError } from '../api/client';

/**
 * Session with Chatwoot. Chatwoot (the parent window) sends a short-lived signed token;
 * it is kept in memory only. The agent shown in the app is whatever the server
 * verifies from that token, never what a message claims.
 */
export type SessionStatus = 'connecting' | 'ready' | 'standalone' | 'error';

export const status = ref<SessionStatus>('connecting');
export const agent = ref<Agent | null>(null);
export const errorMessage = ref('');

const origin = document.querySelector<HTMLMetaElement>('meta[name="chatwoot-origin"]')?.content ?? '';
const HANDSHAKE_TIMEOUT_MS = 10_000;
const REFRESH_TIMEOUT_MS = 8_000;

let token: string | null = null;
let refreshing: Promise<string | null> | null = null;
let resolveRefresh: ((value: string | null) => void) | null = null;
let handshakeTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;

function fail(message: string) {
  errorMessage.value = message;
  status.value = 'error';
}

function post(type: string): boolean {
  try {
    window.parent.postMessage({ type }, origin);
    return true;
  } catch {
    return false;
  }
}

/** Asks Chatwoot for a new token (one request at a time, shared by all callers). */
function requestToken(): Promise<string | null> {
  if (refreshing) return refreshing;
  const promise = new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), REFRESH_TIMEOUT_MS);
    resolveRefresh = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    if (!post('calendar:token-request')) resolve(null);
  });
  refreshing = promise;
  void promise.finally(() => {
    if (refreshing === promise) refreshing = null;
    resolveRefresh = null;
  });
  return promise;
}

export async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = (t: string) =>
    fetch(path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });

  if (!token) token = await requestToken();
  if (!token) {
    fail('Your Chatwoot session could not be refreshed. Reload the page.');
    throw new ApiError(401, ['Your session has expired.']);
  }
  let res = await send(token);
  if (res.status === 401) {
    token = await requestToken();
    if (token) res = await send(token);
    if (!token || res.status === 401) {
      fail('Your Chatwoot session could not be verified. Reload the page.');
      throw new ApiError(401, ['Your session has expired.']);
    }
  }
  return res;
}

async function loadAgent() {
  try {
    const res = await authedFetch('/api/me');
    if (!res.ok) return fail('Could not verify your Chatwoot session.');
    agent.value = (await res.json()) as Agent; // verified by the server
    status.value = 'ready';
  } catch {
    if (status.value !== 'error') fail('Could not reach the calendar server.');
  }
}

function onMessage(event: MessageEvent) {
  if (event.origin !== origin || event.source !== window.parent) return;
  const data = event.data as { type?: string; token?: unknown } | null;
  if (data?.type !== 'calendar:session' || typeof data.token !== 'string' || !data.token) return;
  clearTimeout(handshakeTimer);
  token = data.token;
  if (resolveRefresh) resolveRefresh(token);
  else if (!agent.value) void loadAgent();
}

function handshake() {
  status.value = 'connecting';
  clearTimeout(handshakeTimer);
  if (!origin || origin.includes('__CHATWOOT_ORIGIN__')) return fail('The Chatwoot address is not configured.');
  if (!post('calendar:ready')) return fail('Could not reach Chatwoot.');
  handshakeTimer = setTimeout(() => {
    if (status.value === 'connecting') fail('Chatwoot did not send a session. Reload the page.');
  }, HANDSHAKE_TIMEOUT_MS);
}

export function startSession() {
  if (started) return;
  started = true;
  if (window.parent === window) {
    status.value = 'standalone';
    return;
  }
  window.addEventListener('message', onMessage);
  handshake();
}

export function retrySession() {
  token = null;
  agent.value = null;
  handshake();
}
