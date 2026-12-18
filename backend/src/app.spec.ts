import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { AppModule } from './app.module';
import { securityHeaders } from './security-headers';
import { DatabaseService } from './database/database.service';
import { Pool } from 'pg';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { TEST_DB_URL } from './test-db';

const KEY = 'a'.repeat(64);
const ISSUER = 'http://localhost:3000';
const ORIGIN = 'http://localhost:3000';

function b64(value: object | Buffer): string {
  return Buffer.from(value instanceof Buffer ? value : JSON.stringify(value)).toString('base64url');
}

function mint(overrides: Record<string, unknown> = {}, key = KEY, alg = 'HS256'): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER,
    aud: 'scaledesk-calendar',
    sub: '42',
    name: 'Amina Khan',
    email: 'amina@example.com',
    role: 'agent',
    account_id: 1,
    iat: now,
    exp: now + 600,
    ...overrides,
  };
  const head = b64({ alg, typ: 'JWT' });
  const body = b64(payload);
  const sig = createHmac('sha256', key).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const startsAt = new Date(Date.now() + 3600_000).toISOString();
const endsAt = new Date(Date.now() + 2 * 3600_000).toISOString();
const valid = {
  ticketId: '#900',
  subject: 'Call',
  customerName: 'Jane',
  companyName: 'Acme',
  description: '',
  startsAt,
  endsAt,
};
const range = `from=${encodeURIComponent(new Date(Date.now() - 86400_000).toISOString())}&to=${encodeURIComponent(
  new Date(Date.now() + 5 * 86400_000).toISOString(),
)}`;

describe('calendar API', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  // Stand-in for Chatwoot's conversation API
  let chatwoot: Server;
  const chatwootCalls: Array<{ url: string; token: string | undefined }> = [];

  async function startApp() {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const instance = moduleRef.createNestApplication<NestExpressApplication>();
    instance.use(securityHeaders(ORIGIN));
    await instance.init();
    return instance;
  }

  beforeAll(async () => {
    process.env.CALENDAR_SIGNING_KEY = KEY;
    process.env.CHATWOOT_ORIGIN = ORIGIN;
    process.env.CHATWOOT_ISSUER = ISSUER;
    process.env.DATABASE_URL = TEST_DB_URL;
    chatwoot = createServer((req, res) => {
      chatwootCalls.push({ url: req.url ?? '', token: req.headers['api_access_token'] as string | undefined });
      const reply = (status: number, body: object) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.url === '/api/v1/accounts/1/agents') {
        return reply(200, [
          { id: 42, name: 'Amina Khan', email: 'amina@example.com', role: 'agent' },
          { id: 43, name: 'Bilal Raza', email: 'bilal@example.com', role: 'agent' },
          { id: 44, name: 'Chen Li', email: 'chen@example.com', role: 'administrator' },
        ]);
      }
      if (req.url === '/api/v1/accounts/1/conversations/123') return reply(200, { additional_attributes: { mail_subject: '  Printer is broken ' } });
      if (req.url === '/api/v1/accounts/1/conversations/124') return reply(200, { additional_attributes: { mail_subject: '' } });
      if (req.url === '/api/v1/accounts/1/conversations/125') return reply(200, { additional_attributes: {} });
      reply(404, { error: 'Resource could not be found' });
    });
    await new Promise<void>((resolve) => chatwoot.listen(0, '127.0.0.1', resolve));
    process.env.CHATWOOT_INTERNAL_URL = `http://127.0.0.1:${(chatwoot.address() as AddressInfo).port}`;
    process.env.CHATWOOT_API_TOKEN = 'service-token';
    const pool = new Pool({ connectionString: TEST_DB_URL });
    await pool.query('DROP TABLE IF EXISTS calendar_holiday_agents, calendar_holidays, calendar_booking_attendees, calendar_bookings, calendar_schema_migrations');
    await pool.end();
    app = await startApp(); // runs the migrations on the empty test database
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
    await new Promise((resolve) => chatwoot.close(resolve));
  });

  describe('authentication', () => {
    it('rejects requests without a token', async () => {
      await http.get('/api/me').expect(401);
      await http.get(`/api/entries?${range}`).expect(401);
    });

    it('rejects a token signed with another key', async () => {
      await http.get('/api/me').set(auth(mint({}, 'b'.repeat(64)))).expect(401);
    });

    it('rejects expired tokens, wrong audience, wrong issuer', async () => {
      const past = Math.floor(Date.now() / 1000) - 10;
      await http.get('/api/me').set(auth(mint({ exp: past }))).expect(401);
      await http.get('/api/me').set(auth(mint({ aud: 'other' }))).expect(401);
      await http.get('/api/me').set(auth(mint({ iss: 'http://evil.test' }))).expect(401);
    });

    it('rejects alg "none"', async () => {
      const head = b64({ alg: 'none', typ: 'JWT' });
      const body = b64({ iss: ISSUER, aud: 'scaledesk-calendar', sub: '42', name: 'X', account_id: 1, exp: 9999999999 });
      await http.get('/api/me').set(auth(`${head}.${body}.`)).expect(401);
    });

    it('returns the agent from the token only, ignoring client-supplied ids', async () => {
      const res = await http.get('/api/me?agentId=7').set(auth(mint())).set('X-Agent-Id', '7').expect(200);
      expect(res.body).toMatchObject({ id: 42, name: 'Amina Khan', accountId: 1, role: 'agent' });
    });
  });

  describe('entries', () => {
    it('starts empty and never returns the account id', async () => {
      const first = await http.post('/api/entries').set(auth(mint({ account_id: 77 }))).send(valid).expect(201);
      expect(first.body).not.toHaveProperty('accountId');
      const res = await http.get(`/api/entries?${range}`).set(auth(mint({ account_id: 78 }))).expect(200);
      expect(res.body).toEqual([]);
    });

    it('requires a valid range', async () => {
      await http.get('/api/entries').set(auth(mint())).expect(400);
    });

    it('creates with the agent taken from the token, ignoring body ids', async () => {
      const res = await http
        .post('/api/entries')
        .set(auth(mint()))
        .send({ ...valid, agentId: 1, agentName: 'Hacker', id: 'x' })
        .expect(201);
      expect(res.body).toMatchObject({ agentId: 42, agentName: 'Amina Khan', ticketId: '900' });
      expect(res.body.id).not.toBe('x');
    });

    it('stores the name from the token with the booking, visible to other agents', async () => {
      const created = await http.post('/api/entries').set(auth(mint({ sub: '51', name: 'Name From Token' }))).send(valid).expect(201);
      const list = await http.get(`/api/entries?${range}`).set(auth(mint({ sub: '52', name: 'Someone Else' }))).expect(200);
      expect(list.body.find((e: { id: string }) => e.id === created.body.id)).toMatchObject({ agentId: 51, agentName: 'Name From Token' });
    });

    it('returns 404 for malformed ids without touching the database', async () => {
      await http.patch('/api/entries/not-a-uuid').set(auth(mint())).send(valid).expect(404);
      await http.delete("/api/entries/1'; DROP TABLE calendar_bookings;--").set(auth(mint())).expect(404);
      await http.get(`/api/entries?${range}`).set(auth(mint())).expect(200);
    });

    it('stores injection-looking text as plain data', async () => {
      const text = "x'); DROP TABLE calendar_bookings;--";
      const res = await http.post('/api/entries').set(auth(mint())).send({ ...valid, subject: text }).expect(201);
      expect(res.body.subject).toBe(text);
      const list = await http.get(`/api/entries?${range}`).set(auth(mint())).expect(200);
      expect(list.body.some((e: { subject: string }) => e.subject === text)).toBe(true);
    });

    it('validates input', async () => {
      const res = await http.post('/api/entries').set(auth(mint())).send({ ...valid, ticketId: '', endsAt: startsAt }).expect(400);
      expect(res.body.message.length).toBeGreaterThan(0);
    });

    it('allows the owner to update and delete', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(valid).expect(201);
      const updated = await http
        .patch(`/api/entries/${created.body.id}`)
        .set(auth(mint()))
        .send({ ...valid, description: 'New description', subject: 'Changed', ticketId: '999', customerName: 'Hack', companyName: 'Hack', agentName: 'Hack' })
        .expect(200);
      // only description and date/time can change; everything else is preserved
      expect(updated.body).toMatchObject({
        description: 'New description', subject: 'Call', ticketId: '900', customerName: 'Jane', companyName: 'Acme', agentName: 'Amina Khan',
      });
      expect(updated.body.id).toBe(created.body.id);
      await http.delete(`/api/entries/${created.body.id}`).set(auth(mint())).expect(204);
      await http.delete(`/api/entries/${created.body.id}`).set(auth(mint())).expect(404);
    });


    describe('ticket id', () => {
      it('strips a leading # and stores digits only', async () => {
        const res = await http.post('/api/entries').set(auth(mint())).send({ ...valid, ticketId: ' #0123 ' }).expect(201);
        expect(res.body.ticketId).toBe('123');
      });
      it.each(['abc', '12a', '#', '0', '1.5', '-4', '99999999999', '2147483648', '##5'])('rejects "%s"', async (ticketId) => {
        const res = await http.post('/api/entries').set(auth(mint())).send({ ...valid, ticketId }).expect(400);
        expect(res.body.message).toContain('Ticket ID must be a whole number');
      });
    });

    it('uses the new field labels in validation messages', async () => {
      const res = await http.post('/api/entries').set(auth(mint())).send({ ...valid, customerName: '', companyName: '' }).expect(400);
      expect(res.body.message).toEqual(expect.arrayContaining(['Project name is required', 'Customer/Company name is required']));
    });

    describe('start time must not be in the past', () => {
      const at = (ms: number) => new Date(Date.now() + ms).toISOString();
      const body = (startMs: number) => ({ ...valid, startsAt: at(startMs), endsAt: at(startMs + 3600_000) });
      let pastId: string;
      let pastStart: string;

      beforeAll(async () => {
        // a booking that already started (inserted directly, as it could not be created now)
        const pool = new Pool({ connectionString: TEST_DB_URL });
        const start = new Date(Date.now() - 2 * 3600_000);
        pastStart = start.toISOString();
        const { rows } = await pool.query(
          `INSERT INTO calendar_bookings (account_id, agent_id, agent_name, ticket_id, subject, customer_name, company_name, starts_at, ends_at)
           VALUES (1, 42, 'Amina Khan', '5', 'Old', 'P', 'C', $1, $2) RETURNING id`,
          [start, new Date(start.getTime() + 3600_000)],
        );
        pastId = rows[0].id;
        await pool.end();
      });

      it('rejects creating in the past, allows now and the future', async () => {
        const res = await http.post('/api/entries').set(auth(mint())).send(body(-24 * 3600_000)).expect(400);
        expect(res.body.message).toContain('Start time cannot be earlier than the current time');
        await http.post('/api/entries').set(auth(mint())).send(body(-6 * 60_000)).expect(400); // beyond the 5-minute grace
        await http.post('/api/entries').set(auth(mint())).send(body(-2 * 60_000)).expect(201); // within the grace
        await http.post('/api/entries').set(auth(mint())).send(body(60_000)).expect(201);
      });

      it('lets a past booking get a new description when its time is unchanged', async () => {
        const res = await http
          .patch(`/api/entries/${pastId}`)
          .set(auth(mint()))
          .send({ description: 'Notes added later', startsAt: pastStart, endsAt: new Date(Date.parse(pastStart) + 3600_000).toISOString() })
          .expect(200);
        expect(res.body.description).toBe('Notes added later');
      });

      it('treats a start that only lost its seconds as unchanged', async () => {
        const minute = new Date(Math.floor(Date.parse(pastStart) / 60_000) * 60_000);
        await http
          .patch(`/api/entries/${pastId}`)
          .set(auth(mint()))
          .send({ description: 'Seconds dropped', startsAt: minute.toISOString(), endsAt: new Date(minute.getTime() + 3600_000).toISOString() })
          .expect(200);
      });

      it('rejects moving a booking to a past start, allows a future start', async () => {
        const past = body(-3 * 3600_000);
        await http.patch(`/api/entries/${pastId}`).set(auth(mint())).send(past).expect(400);
        await http.patch(`/api/entries/${pastId}`).set(auth(mint())).send(body(5 * 3600_000)).expect(200);
      });

      it('checks ownership before the time rule', async () => {
        await http.patch(`/api/entries/${pastId}`).set(auth(mint({ sub: '43' }))).send(body(-3 * 3600_000)).expect(403);
      });
    });

    describe('ticket subject lookup', () => {
      const get = (id: string, token = mint()) => http.get(`/api/tickets/${encodeURIComponent(id)}/subject`).set(auth(token));

      it('needs a valid token', async () => {
        await http.get('/api/tickets/123/subject').expect(401);
      });

      it('returns the trimmed mail_subject', async () => {
        chatwootCalls.length = 0;
        const res = await get('123').expect(200);
        expect(res.body).toEqual({ subject: 'Printer is broken' });
        expect(chatwootCalls).toEqual([{ url: '/api/v1/accounts/1/conversations/123', token: 'service-token' }]);
      });

      it('accepts #123', async () => {
        expect((await get('#123').expect(200)).body.subject).toBe('Printer is broken');
      });

      it('returns an empty subject when mail_subject is empty, missing, or the conversation does not exist', async () => {
        expect((await get('124').expect(200)).body).toEqual({ subject: '' });
        expect((await get('125').expect(200)).body).toEqual({ subject: '' });
        expect((await get('999').expect(200)).body).toEqual({ subject: '' });
      });

      it('always uses the account of the token', async () => {
        chatwootCalls.length = 0;
        await get('123', mint({ account_id: 2 })).expect(200);
        expect(chatwootCalls[0].url).toBe('/api/v1/accounts/2/conversations/123');
      });

      it('rejects non-numeric ids without calling Chatwoot', async () => {
        chatwootCalls.length = 0;
        for (const id of ['abc', '1/../../x', '12a', '0']) await get(id).expect(400);
        expect(chatwootCalls).toEqual([]);
      });
    });

    it('forbids other agents, admins included, from changing an entry', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(valid).expect(201);
      const other = mint({ sub: '43', name: 'Other' });
      const admin = mint({ sub: '44', name: 'Boss', role: 'administrator' });
      for (const token of [other, admin]) {
        await http.patch(`/api/entries/${created.body.id}`).set(auth(token)).send(valid).expect(403);
        await http.delete(`/api/entries/${created.body.id}`).set(auth(token)).expect(403);
      }
      // still visible to them
      const list = await http.get(`/api/entries?${range}`).set(auth(admin)).expect(200);
      expect(list.body.some((e: { id: string }) => e.id === created.body.id)).toBe(true);
    });

    it('does not show or allow access across accounts', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(valid).expect(201);
      const foreign = mint({ account_id: 2 });
      const list = await http.get(`/api/entries?${range}`).set(auth(foreign)).expect(200);
      expect(list.body.some((e: { id: string }) => e.id === created.body.id)).toBe(false);
      await http.delete(`/api/entries/${created.body.id}`).set(auth(foreign)).expect(404);
    });
  });

  describe('agents', () => {
    it('needs a token', async () => {
      await http.get('/api/agents').expect(401);
    });

    it('lists id and name of the agents of the token account, reading Chatwoot with the service token', async () => {
      const res = await http.get('/api/agents').set(auth(mint())).expect(200);
      expect(res.body).toEqual([
        { id: 42, name: 'Amina Khan' },
        { id: 43, name: 'Bilal Raza' },
        { id: 44, name: 'Chen Li' },
      ]);
      const call = chatwootCalls.filter((c) => c.url === '/api/v1/accounts/1/agents').pop();
      expect(call?.token).toBe('service-token');
    });

    it('keeps the list for a short time instead of calling Chatwoot for every request', async () => {
      await http.get('/api/agents').set(auth(mint())).expect(200);
      const before = chatwootCalls.filter((c) => c.url === '/api/v1/accounts/1/agents').length;
      await http.get('/api/agents').set(auth(mint())).expect(200);
      expect(chatwootCalls.filter((c) => c.url === '/api/v1/accounts/1/agents').length).toBe(before);
    });

    it('answers 503 when the agents of the account cannot be read', async () => {
      const res = await http.get('/api/agents').set(auth(mint({ account_id: 9 }))).expect(503);
      expect(JSON.stringify(res.body)).not.toContain('service-token');
    });
  });

  describe('invited agents', () => {
    const invite = (ids: number[], extra: object = {}) => ({ ...valid, ticketId: '910', attendees: ids, ...extra });

    it('saves several invited agents with names from Chatwoot, not from the browser', async () => {
      const res = await http.post('/api/entries').set(auth(mint())).send(invite([43, 44], { attendeeNames: ['Fake'] })).expect(201);
      expect(res.body.attendees).toEqual([
        { agentId: 43, agentName: 'Bilal Raza' },
        { agentId: 44, agentName: 'Chen Li' },
      ]);
      const list = await http.get(`/api/entries?${range}`).set(auth(mint({ sub: '43', name: 'Bilal Raza' }))).expect(200);
      const found = list.body.find((e: { id: string }) => e.id === res.body.id);
      expect(found.attendees.map((a: { agentId: number }) => a.agentId)).toEqual([43, 44]);
    });

    it('defaults to no invited agents and removes duplicates', async () => {
      const none = await http.post('/api/entries').set(auth(mint())).send({ ...valid, ticketId: '911' }).expect(201);
      expect(none.body.attendees).toEqual([]);
      const twice = await http.post('/api/entries').set(auth(mint())).send(invite([43, 43])).expect(201);
      expect(twice.body.attendees).toHaveLength(1);
    });

    it('rejects yourself, unknown agents and malformed lists', async () => {
      await http.post('/api/entries').set(auth(mint())).send(invite([42])).expect(400);
      await http.post('/api/entries').set(auth(mint())).send(invite([999])).expect(400);
      await http.post('/api/entries').set(auth(mint())).send(invite(['43'] as unknown as number[])).expect(400);
      await http.post('/api/entries').set(auth(mint())).send(invite([0])).expect(400);
      await http.post('/api/entries').set(auth(mint())).send({ ...invite([]), attendees: 'all' }).expect(400);
    });

    it('does not save the task when an invited agent is rejected', async () => {
      const before = (await http.get(`/api/entries?${range}`).set(auth(mint()))).body.length;
      await http.post('/api/entries').set(auth(mint())).send(invite([999], { ticketId: '912' })).expect(400);
      const after = (await http.get(`/api/entries?${range}`).set(auth(mint()))).body.length;
      expect(after).toBe(before);
    });

    it('lets the owner change the invitations, and leaves them alone when the field is absent', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(invite([43])).expect(201);
      const id = created.body.id;
      const edit = { description: 'x', startsAt: created.body.startsAt, endsAt: created.body.endsAt };

      const same = await http.patch(`/api/entries/${id}`).set(auth(mint())).send(edit).expect(200);
      expect(same.body.attendees.map((a: { agentId: number }) => a.agentId)).toEqual([43]);

      const changed = await http.patch(`/api/entries/${id}`).set(auth(mint())).send({ ...edit, attendees: [44] }).expect(200);
      expect(changed.body.attendees.map((a: { agentId: number }) => a.agentId)).toEqual([44]);

      const cleared = await http.patch(`/api/entries/${id}`).set(auth(mint())).send({ ...edit, attendees: [] }).expect(200);
      expect(cleared.body.attendees).toEqual([]);

      await http.patch(`/api/entries/${id}`).set(auth(mint())).send({ ...edit, attendees: [42] }).expect(400);
      await http.patch(`/api/entries/${id}`).set(auth(mint())).send({ ...edit, attendees: [999] }).expect(400);
    });

    it('does not let an invited agent change the task', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(invite([43])).expect(201);
      const other = mint({ sub: '43', name: 'Bilal Raza' });
      await http.patch(`/api/entries/${created.body.id}`).set(auth(other))
        .send({ description: 'x', startsAt: created.body.startsAt, endsAt: created.body.endsAt, attendees: [] }).expect(403);
      await http.delete(`/api/entries/${created.body.id}`).set(auth(other)).expect(403);
    });

    it('deletes the invitations with the task', async () => {
      const created = await http.post('/api/entries').set(auth(mint())).send(invite([43, 44])).expect(201);
      await http.delete(`/api/entries/${created.body.id}`).set(auth(mint())).expect(204);
      const pool = new Pool({ connectionString: TEST_DB_URL });
      const left = await pool.query('SELECT 1 FROM calendar_booking_attendees WHERE booking_id = $1', [created.body.id]);
      await pool.end();
      expect(left.rowCount).toBe(0);
    });

    it('answers 503 and saves nothing when the agents cannot be checked', async () => {
      const res = await http.post('/api/entries').set(auth(mint({ account_id: 9 }))).send(invite([43])).expect(503);
      expect(res.body.message).toMatch(/agent list/i);
      const list = await http.get(`/api/entries?${range}`).set(auth(mint({ account_id: 9 }))).expect(200);
      expect(list.body).toEqual([]);
    });
  });

  describe('holidays', () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const holiday = (extra: object = {}) => ({ name: 'Winter break', startDate: day(3), endDate: day(5), agents: [42, 43], ...extra });
    const hRange = `from=${day(-2)}&to=${day(30)}`;

    it('needs a token', async () => {
      await http.get(`/api/holidays?${hRange}`).expect(401);
      await http.post('/api/holidays').send(holiday()).expect(401);
    });

    it('creates a holiday with agent names from Chatwoot and shows it to every agent of the account', async () => {
      const res = await http.post('/api/holidays').set(auth(mint())).send(holiday({ agentNames: ['Fake'] })).expect(201);
      expect(res.body).toMatchObject({ name: 'Winter break', startDate: day(3), endDate: day(5), createdBy: 42, createdByName: 'Amina Khan' });
      expect(res.body.agents).toEqual([
        { agentId: 42, agentName: 'Amina Khan' },
        { agentId: 43, agentName: 'Bilal Raza' },
      ]);
      expect(res.body).not.toHaveProperty('accountId');

      const seen = await http.get(`/api/holidays?${hRange}`).set(auth(mint({ sub: '44', name: 'Chen Li' }))).expect(200);
      expect(seen.body.map((h: { id: string }) => h.id)).toContain(res.body.id);
    });

    it('keeps calendar days exactly as sent (no time zone shift)', async () => {
      const res = await http.post('/api/holidays').set(auth(mint())).send(holiday({ startDate: day(10), endDate: day(10) })).expect(201);
      expect(res.body.startDate).toBe(day(10));
      expect(res.body.endDate).toBe(day(10));
    });

    it('only returns holidays that touch the requested days', async () => {
      const far = await http.post('/api/holidays').set(auth(mint())).send(holiday({ name: 'Far away', startDate: day(200), endDate: day(201) })).expect(201);
      const res = await http.get(`/api/holidays?${hRange}`).set(auth(mint())).expect(200);
      expect(res.body.map((h: { id: string }) => h.id)).not.toContain(far.body.id);
      const edge = await http.get(`/api/holidays?from=${day(201)}&to=${day(202)}`).set(auth(mint())).expect(200);
      expect(edge.body.map((h: { id: string }) => h.id)).toContain(far.body.id);
    });

    it('validates the input', async () => {
      const post = (body: object) => http.post('/api/holidays').set(auth(mint())).send(body);
      await post(holiday({ name: '  ' })).expect(400);
      await post(holiday({ name: 'x'.repeat(201) })).expect(400);
      await post(holiday({ startDate: '2026-02-30' })).expect(400);
      await post(holiday({ startDate: 'tomorrow' })).expect(400);
      await post(holiday({ startDate: day(5), endDate: day(3) })).expect(400);
      await post(holiday({ startDate: day(0), endDate: day(400) })).expect(400);
      await post(holiday({ agents: [] })).expect(400);
      await post(holiday({ agents: undefined })).expect(400);
      await post(holiday({ agents: ['42'] })).expect(400);
      await post(holiday({ agents: [999] })).expect(400);
      const res = await post({}).expect(400);
      expect(res.body.message).toEqual(expect.arrayContaining(['Holiday name is required', 'Select at least one agent']));
    });

    it('rejects a start date in the past', async () => {
      await http.post('/api/holidays').set(auth(mint())).send(holiday({ startDate: day(-3), endDate: day(-2) })).expect(400);
      await http.post('/api/holidays').set(auth(mint())).send(holiday({ startDate: day(0), endDate: day(0) })).expect(201);
    });

    it('lets any agent of the account change and delete it', async () => {
      const created = await http.post('/api/holidays').set(auth(mint())).send(holiday()).expect(201);
      const other = mint({ sub: '44', name: 'Chen Li' });
      const updated = await http.patch(`/api/holidays/${created.body.id}`).set(auth(other))
        .send(holiday({ name: 'Renamed', agents: [44] })).expect(200);
      expect(updated.body).toMatchObject({ name: 'Renamed', createdBy: 42, createdByName: 'Amina Khan' });
      expect(updated.body.agents).toEqual([{ agentId: 44, agentName: 'Chen Li' }]);
      await http.delete(`/api/holidays/${created.body.id}`).set(auth(other)).expect(204);
      await http.delete(`/api/holidays/${created.body.id}`).set(auth(other)).expect(404);
    });

    it('lets a started holiday keep its start date but not move it into the past', async () => {
      const pool = new Pool({ connectionString: TEST_DB_URL });
      const created = await http.post('/api/holidays').set(auth(mint())).send(holiday()).expect(201);
      await pool.query('UPDATE calendar_holidays SET start_date = $1::date WHERE id = $2', [day(-4), created.body.id]);
      await pool.end();
      const keep = holiday({ name: 'Still on', startDate: day(-4), endDate: day(2) });
      await http.patch(`/api/holidays/${created.body.id}`).set(auth(mint())).send(keep).expect(200);
      await http.patch(`/api/holidays/${created.body.id}`).set(auth(mint())).send({ ...keep, startDate: day(-5) }).expect(400);
    });

    it('returns 404 for malformed ids and holidays of other accounts', async () => {
      await http.patch('/api/holidays/not-a-uuid').set(auth(mint())).send(holiday()).expect(404);
      await http.delete('/api/holidays/not-a-uuid').set(auth(mint())).expect(404);
      const created = await http.post('/api/holidays').set(auth(mint())).send(holiday()).expect(201);
      await http.delete(`/api/holidays/${created.body.id}`).set(auth(mint({ account_id: 2 }))).expect(404);
      const other = await http.get(`/api/holidays?${hRange}`).set(auth(mint({ account_id: 2 }))).expect(200);
      expect(other.body).toEqual([]);
    });

    it('requires a valid range', async () => {
      await http.get('/api/holidays').set(auth(mint())).expect(400);
      await http.get(`/api/holidays?from=${day(5)}&to=${day(1)}`).set(auth(mint())).expect(400);
      await http.get(`/api/holidays?from=${day(0)}&to=${day(900)}`).set(auth(mint())).expect(400);
    });

    it('stores injection-looking text as plain data', async () => {
      const name = `x'); DROP TABLE calendar_holidays; --`;
      const res = await http.post('/api/holidays').set(auth(mint())).send(holiday({ name })).expect(201);
      expect(res.body.name).toBe(name);
      await http.get(`/api/holidays?${hRange}`).set(auth(mint())).expect(200);
    });
  });

  it('keeps bookings after the app restarts (persistence)', async () => {
    const created = await http.post('/api/entries').set(auth(mint())).send({ ...valid, subject: 'Survives restart' }).expect(201);
    await app.close();
    app = await startApp();
    http = request(app.getHttpServer());
    const list = await http.get(`/api/entries?${range}`).set(auth(mint({ sub: '99', name: 'Different Session' }))).expect(200);
    expect(list.body.find((e: { id: string }) => e.id === created.body.id)).toMatchObject({ subject: 'Survives restart', agentName: 'Amina Khan' });
  });

  it('returns a generic 503 when the database fails at runtime', async () => {
    const failing = await startApp();
    await (failing.get(DatabaseService) as unknown as { pool: Pool }).pool.end(); // simulate the database going away
    const res = await request(failing.getHttpServer()).get(`/api/entries?${range}`).set(auth(mint())).expect(503);
    expect(JSON.stringify(res.body)).not.toMatch(/pool|select|calendar_bookings/i);
    expect(res.body.message).toBe('Calendar storage is unavailable');
    await failing.close().catch(() => undefined);
  });

  it('sets framing and content security headers', async () => {
    const res = await http.get('/api/me').set(auth(mint()));
    expect(res.headers['content-security-policy']).toContain(`frame-ancestors ${ORIGIN}`);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
