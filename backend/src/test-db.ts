// Shared by the specs. Needs a PostgreSQL test database, see README ("Tests").
export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://scaledesk_app:dev-pass@localhost:5432/scaledesk_test';
