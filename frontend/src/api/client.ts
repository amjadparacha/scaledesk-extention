import { authedFetch } from '../composables/useSession';

/** An error answer from the API; `messages` are safe to show to the agent. */
export class ApiError extends Error {
  constructor(public status: number, public messages: string[]) {
    super(messages.join(' '));
  }
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await authedFetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, ['Could not reach the server. Check your connection and try again.']);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    const messages = Array.isArray(message) ? message : [typeof message === 'string' ? message : 'Something went wrong.'];
    throw new ApiError(res.status, messages);
  }
  return data as T;
}
