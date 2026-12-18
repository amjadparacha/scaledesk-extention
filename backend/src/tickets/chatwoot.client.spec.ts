import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ChatwootClient } from './chatwoot.client';

describe('ChatwootClient', () => {
  let server: Server;
  let baseUrl: string;
  let handler: (url: string, res: import('node:http').ServerResponse) => void;

  beforeAll(async () => {
    server = createServer((req, res) => handler(req.url ?? '', res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const json = (status: number, body: unknown) => (_: string, res: import('node:http').ServerResponse) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const client = (options: Partial<ConstructorParameters<typeof ChatwootClient>[0]> = {}) =>
    new ChatwootClient({ baseUrl, token: 't', timeoutMs: 300, ...options });

  it('caps the subject at 200 characters', async () => {
    handler = json(200, { additional_attributes: { mail_subject: 'x'.repeat(500) } });
    expect((await client().conversationSubject(1, 5)).length).toBe(200);
  });

  it('ignores a mail_subject that is not text', async () => {
    handler = json(200, { additional_attributes: { mail_subject: { evil: true } } });
    expect(await client().conversationSubject(1, 5)).toBe('');
    handler = json(200, null);
    expect(await client().conversationSubject(1, 5)).toBe('');
  });

  it.each([401, 403, 404, 500])('returns an empty subject for HTTP %s', async (status) => {
    handler = json(status, { error: 'x' });
    expect(await client().conversationSubject(1, 5)).toBe('');
  });

  it('returns an empty subject on timeout, invalid JSON and unreachable server', async () => {
    handler = () => undefined; // never answers
    expect(await client().conversationSubject(1, 5)).toBe('');
    handler = (_, res) => res.end('not json');
    expect(await client().conversationSubject(1, 5)).toBe('');
    expect(await client({ baseUrl: 'http://127.0.0.1:1' }).conversationSubject(1, 5)).toBe('');
  });

  it('does nothing without a configured address and token', async () => {
    handler = () => {
      throw new Error('must not be called');
    };
    expect(await client({ token: '' }).conversationSubject(1, 5)).toBe('');
    expect(client({ baseUrl: '' }).enabled).toBe(false);
  });
});
