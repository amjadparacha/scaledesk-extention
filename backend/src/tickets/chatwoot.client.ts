import { Logger } from '@nestjs/common';

export interface ChatwootClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs?: number;
}

const MAX_SUBJECT = 200;
const AGENTS_CACHE_MS = 60_000;

export interface AgentRef {
  id: number;
  name: string;
}

/**
 * Reads a conversation's email subject from Chatwoot's own API:
 *   GET {baseUrl}/api/v1/accounts/{account}/conversations/{id}  ->  additional_attributes.mail_subject
 * Runs on the server only; the access token never reaches the browser and is never logged.
 * Every problem ends as an empty subject (the agent can type one), with the reason in the log.
 */
export class ChatwootClient {
  private readonly logger = new Logger(ChatwootClient.name);
  private readonly timeoutMs: number;
  private readonly agentCache = new Map<number, { at: number; agents: AgentRef[] }>();

  constructor(private readonly options: ChatwootClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    if (!this.enabled) {
      this.logger.warn('CHATWOOT_INTERNAL_URL / CHATWOOT_API_TOKEN not set: ticket subjects will not be filled in');
    }
  }

  get enabled(): boolean {
    return Boolean(this.options.baseUrl && this.options.token);
  }

  /** accountId and conversationId must already be validated integers. */
  async conversationSubject(accountId: number, conversationId: number): Promise<string> {
    if (!this.enabled) return '';
    const url = `${this.options.baseUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}`;
    try {
      const res = await fetch(url, {
        headers: { api_access_token: this.options.token, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: 'error',
      });
      if (res.status === 404 || res.status === 403) return ''; // not found or not visible: no subject
      if (res.status === 401) {
        this.logger.error('Chatwoot rejected CHATWOOT_API_TOKEN (401): check the token');
        return '';
      }
      if (!res.ok) {
        this.logger.warn(`Chatwoot answered ${res.status} for a conversation lookup`);
        return '';
      }
      const body = (await res.json()) as { additional_attributes?: { mail_subject?: unknown } } | null;
      const subject = body?.additional_attributes?.mail_subject;
      return typeof subject === 'string' ? subject.trim().slice(0, MAX_SUBJECT) : '';
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error';
      this.logger.warn(`Chatwoot lookup failed: ${reason}`);
      return '';
    }
  }

  /**
   * The agents of an account, from GET {baseUrl}/api/v1/accounts/{account}/agents, kept for a minute.
   * Returns null when the list cannot be read (not configured, Chatwoot unreachable or refusing),
   * so callers can tell "no such agent" from "cannot check".
   */
  async accountAgents(accountId: number): Promise<AgentRef[] | null> {
    if (!this.enabled) return null;
    const cached = this.agentCache.get(accountId);
    if (cached && Date.now() - cached.at < AGENTS_CACHE_MS) return cached.agents;
    const url = `${this.options.baseUrl}/api/v1/accounts/${accountId}/agents`;
    try {
      const res = await fetch(url, {
        headers: { api_access_token: this.options.token, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: 'error',
      });
      if (!res.ok) {
        this.logger.warn(`Chatwoot answered ${res.status} for the agent list${res.status === 401 ? ' (check CHATWOOT_API_TOKEN)' : ''}`);
        return null;
      }
      const body = (await res.json()) as unknown;
      if (!Array.isArray(body)) return null;
      const agents: AgentRef[] = [];
      for (const item of body as Array<{ id?: unknown; name?: unknown }>) {
        if (Number.isInteger(item?.id) && typeof item?.name === 'string' && item.name.trim()) {
          agents.push({ id: item.id as number, name: item.name.trim().slice(0, 255) });
        }
      }
      this.agentCache.set(accountId, { at: Date.now(), agents });
      return agents;
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error';
      this.logger.warn(`Chatwoot agent list failed: ${reason}`);
      return null;
    }
  }
}
