import { HttpException, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { AppConfig } from '../config';
import { runMigrations } from './migrate';

/** Runs one parameterized statement inside a transaction. */
export type Runner = <R extends QueryResultRow>(text: string, params?: unknown[]) => Promise<R[]>;

const CONNECT_ATTEMPTS = 5;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Host, port and database of the URL for log messages (never the password). */
function describe(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || '5432'}/${u.pathname.slice(1)}`;
  } catch {
    return 'DATABASE_URL (not a valid URL)';
  }
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

  constructor(private readonly config: AppConfig) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: 10,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
    });
    // An idle connection dropping must not crash the process
    this.pool.on('error', (error) => this.logger.error(`Idle database connection error: ${error.message}`));
  }

  /** Connects (with a few retries), then applies pending migrations. Fails fast otherwise. */
  async onModuleInit(): Promise<void> {
    const target = describe(this.config.databaseUrl);
    for (let attempt = 1; ; attempt++) {
      try {
        await this.pool.query('SELECT 1');
        break;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (attempt >= CONNECT_ATTEMPTS) {
          throw new Error(`Cannot connect to the database at ${target}: ${reason}`);
        }
        this.logger.warn(`Database at ${target} not reachable (attempt ${attempt}/${CONNECT_ATTEMPTS}): ${reason}`);
        await sleep(attempt * 1_000);
      }
    }
    const applied = await runMigrations(this.pool);
    this.logger.log(`Database ready at ${target}${applied.length ? `; applied ${applied.join(', ')}` : ''}`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  /** Runs one parameterized statement. Failures are logged here and surface to callers as a generic 503. */
  async query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
    try {
      return (await this.pool.query<T>(text, params)).rows;
    } catch (error) {
      const e = error as { code?: string; message?: string };
      // code and message only: never the statement parameters
      this.logger.error(`Database error ${e.code ?? ''}: ${e.message ?? 'unknown'}`);
      throw new ServiceUnavailableException('Calendar storage is unavailable');
    }
  }

  /**
   * Runs `work` in one transaction (all statements succeed or none does). Database failures
   * surface as the same generic 503; an HttpException thrown by `work` is passed on unchanged.
   */
  async transaction<T>(work: (run: Runner) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch (error) {
      this.logger.error(`Database error: ${error instanceof Error ? error.message : 'cannot connect'}`);
      throw new ServiceUnavailableException('Calendar storage is unavailable');
    }
    try {
      await client.query('BEGIN');
      const run: Runner = async <R extends QueryResultRow>(text: string, params: unknown[] = []) => (await client.query<R>(text, params)).rows;
      const result = await work(run);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof HttpException) throw error;
      const e = error as { code?: string; message?: string };
      this.logger.error(`Database error ${e.code ?? ''}: ${e.message ?? 'unknown'}`);
      throw new ServiceUnavailableException('Calendar storage is unavailable');
    } finally {
      client.release();
    }
  }
}
