import 'reflect-metadata';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { AppConfig } from '../config';
import { TEST_DB_URL } from '../test-db';
import { DatabaseService } from './database.service';
import { MIGRATIONS_DIR, runMigrations } from './migrate';

describe('migrations', () => {
  let pool: Pool;
  beforeAll(() => (pool = new Pool({ connectionString: TEST_DB_URL })));
  afterAll(() => pool.end());

  it('applies once, records checksums, and refuses a changed file', async () => {
    await pool.query('DROP TABLE IF EXISTS calendar_holiday_agents, calendar_holidays, calendar_booking_attendees, calendar_bookings, calendar_schema_migrations');
    const dir = mkdtempSync(join(tmpdir(), 'migrations-'));
    for (const f of readdirSync(MIGRATIONS_DIR)) writeFileSync(join(dir, f), readFileSync(join(MIGRATIONS_DIR, f)));

    expect(await runMigrations(pool, dir)).toEqual([
      '001_create_calendar_bookings.sql',
      '002_create_booking_attendees.sql',
      '003_create_holidays.sql',
    ]);
    expect(await runMigrations(pool, dir)).toEqual([]); // nothing new

    writeFileSync(join(dir, '001_create_calendar_bookings.sql'), '-- edited after it was applied\n');
    await expect(runMigrations(pool, dir)).rejects.toThrow(/changed after it was applied/);
  });

  it('enforces the booking constraints in the database itself', async () => {
    await pool.query('DROP TABLE IF EXISTS calendar_holiday_agents, calendar_holidays, calendar_booking_attendees, calendar_bookings, calendar_schema_migrations');
    await runMigrations(pool);
    const insert = (start: string, end: string, subject = 's') =>
      pool.query(
        `INSERT INTO calendar_bookings (account_id, agent_id, agent_name, ticket_id, subject, customer_name, company_name, starts_at, ends_at)
         VALUES (1, 1, 'A', '#1', $3, 'C', 'Co', $1, $2)`,
        [start, end, subject],
      );
    await expect(insert('2026-01-01T10:00Z', '2026-01-01T09:00Z')).rejects.toThrow(/end_after_start/);
    await expect(insert('2026-01-01T10:00Z', '2026-01-03T10:00Z')).rejects.toThrow(/max_24h/);
    await expect(insert('2026-01-01T10:00Z', '2026-01-01T11:00Z', '   ')).rejects.toThrow(/check constraint/);
    await expect(insert('2026-01-01T10:00Z', '2026-01-01T11:00Z')).resolves.toBeDefined();
  });
});

describe('startup', () => {
  it('fails fast with a clear message (and no password) when the database is unreachable', async () => {
    const service = new DatabaseService({ databaseUrl: 'postgres://u:secret-pass@127.0.0.1:1/nothing' } as AppConfig);
    jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0 as unknown as NodeJS.Timeout;
    }) as typeof setTimeout); // skip the retry waits
    const error = await service.onModuleInit().then(
      () => new Error('expected a failure'),
      (e: Error) => e,
    );
    expect(error.message).toMatch(/Cannot connect to the database at 127\.0\.0\.1:1\/nothing/);
    expect(error.message).not.toContain('secret-pass');
    jest.restoreAllMocks();
    await service.onModuleDestroy();
  }, 30_000);
});

describe('SQL safety', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [join(dir, e.name)] : [],
    );

  it('never builds SQL with string interpolation or concatenation', () => {
    const offenders = walk(join(__dirname, '..')).filter((file) => {
      const source = readFileSync(file, 'utf8');
      return /\.query(<[^>]*>)?\(\s*`[^`]*\$\{/.test(source) || /\.query(<[^>]*>)?\(\s*['"`][^'"`]*['"`]\s*\+/.test(source);
    });
    expect(offenders).toEqual([]);
  });
});
