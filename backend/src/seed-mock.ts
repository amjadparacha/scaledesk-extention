// Development/testing only:  npm run seed:mock -- --account 1
// Inserts sample bookings from three fake agents. Safe to run again (replaces its own rows).
import 'reflect-metadata';
import { AppConfig } from './config';
import { DatabaseService } from './database/database.service';
import { EntriesRepository } from './entries/entries.repository';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const FAKE_AGENT_IDS = [9001, 9002, 9003];

// [dayOffset, startHourUtc, minutes, ticketId, subject, customer, company, agentId, agentName]
const SAMPLE: Array<[number, number, number, string, string, string, string, number, string]> = [
  [-3, 5, 45, '5012', 'Onboarding walkthrough', 'Ayesha Malik', 'Nimbus Retail', 9001, 'Sara Khan'],
  [-1, 7, 30, '5030', 'Refund follow-up', 'Daniel Ross', 'Acme Corp', 9002, 'Omar Ali'],
  [0, 5, 30, '5044', 'Login issue call', 'Hira Noor', 'Globex', 9001, 'Sara Khan'],
  [0, 8, 60, '5047', 'Data export bug review', 'Kevin Lee', 'Initech', 9003, 'Lena Park'],
  [1, 6, 45, '5051', 'Billing question', 'Maria Gomez', 'Zenith Ltd', 9002, 'Omar Ali'],
  [2, 9, 30, '5060', 'Renewal discussion', 'Bilal Ahmed', 'Umbrella Co', 9003, 'Lena Park'],
  [2, 9, 45, '5061', 'API timeout escalation', 'Chen Wei', 'Stark Industries', 9001, 'Sara Khan'],
  [4, 4, 60, '5075', 'Training for new integration', 'Fatima Shah', 'Wayne Group', 9002, 'Omar Ali'],
  [6, 7, 30, '5088', 'Password reset follow-up', 'Tom Baker', 'Hooli', 9003, 'Lena Park'],
  [9, 6, 45, '5102', 'Quarterly account review', 'Nadia Iqbal', 'Pied Piper', 9001, 'Sara Khan'],
];

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed mock data when NODE_ENV=production');
  const flag = process.argv.indexOf('--account');
  const accountId = Number(process.argv[flag + 1]);
  if (flag === -1 || !Number.isInteger(accountId) || accountId < 1) throw new Error('Usage: npm run seed:mock -- --account <account id>');
  if (!process.env.DATABASE_URL) throw new Error('Missing environment variable: DATABASE_URL');

  const db = new DatabaseService({ databaseUrl: process.env.DATABASE_URL } as AppConfig);
  await db.onModuleInit();
  try {
    const repository = new EntriesRepository(db);
    await db.query('DELETE FROM calendar_bookings WHERE account_id = $1 AND agent_id = ANY($2::int[])', [accountId, FAKE_AGENT_IDS]);
    const midnight = new Date();
    midnight.setUTCHours(0, 0, 0, 0);
    for (const [offset, hour, minutes, ticketId, subject, customerName, companyName, agentId, agentName] of SAMPLE) {
      const start = midnight.getTime() + offset * DAY + hour * HOUR;
      await repository.insert({
        accountId, agentId, agentName, ticketId, subject, customerName, companyName, description: '', attendees: [],
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + minutes * 60_000).toISOString(),
      });
    }
    console.log(`Inserted ${SAMPLE.length} mock bookings for account ${accountId}`);
  } finally {
    await db.onModuleDestroy();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
