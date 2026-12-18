# Support Calendar (Vue 3 + Nest.js + PostgreSQL)

Runs inside ScaleDesk as an iframe. ScaleDesk sends a short-lived signed token; the Nest.js server
verifies it and decides who the agent is. Bookings are stored in PostgreSQL (database `scaledesk`).

## Rules enforced by the server
- Every agent in the account sees every booking of that account.
- Only the creator can edit or delete a booking (administrators too). The check is part of the SQL `WHERE`.
- Agent id, agent name and account come only from the verified token, never from the request.
  The creator's name is saved with the booking, so later renames in ScaleDesk do not change old bookings.
- **Invited agents:** a task can have several invited agents. The browser sends agent ids only; the server checks
  them against ScaleDesk's `GET /api/v1/accounts/{id}/agents` (with `CHATWOOT_API_TOKEN`, never sent to the browser),
  takes the names from that answer, and refuses unknown agents or the creator. Only the creator can change the invitations.
  `GET /api/agents` gives the page `id` and `name` of the account's agents (kept for 60 seconds). Without
  `CHATWOOT_INTERNAL_URL` / `CHATWOOT_API_TOKEN` the list is unavailable and inviting returns 503.
- **Holidays:** account-wide days off for chosen agents (`/api/holidays`). Any agent of the account can create, edit or
  delete them. Dates are plain calendar days (no time zone), the start cannot be in the past, and they are shown
  on the calendar only (they do not block tasks).
- Migrations `002` (invitations) and `003` (holidays) run at startup like `001`; no ScaleDesk table is touched.

## 1. One-time database setup
Creates the role `scaledesk_app` and database `scaledesk` (ScaleDesk's database and roles are untouched; safe to re-run).
Connect as a Postgres admin through the usual `PG*` variables (needs `psql`):
```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=<admin password> \
SCALEDESK_DB_PASSWORD='<choose a password>' ./db/init.sh
```
With ScaleDesk's docker compose Postgres (port 5432 is published) the command above works as is.
Without `psql` installed: `docker compose exec -T postgres env SCALEDESK_DB_PASSWORD='<pw>' bash -s < db/init.sh`
(run from the ScaleDesk folder, use `PGUSER=postgres`).

Tables are created automatically when the calendar starts (`backend/migrations/*.sql`). The app stops with a clear
message if the database is unreachable or a migration fails.

## 2. Environment variables
| Name | Value |
|---|---|
| `DATABASE_URL` | `postgres://scaledesk_app:<password>@<host>:5432/scaledesk` (URL-encode special characters in the password) |
| `CALENDAR_SIGNING_KEY` | `bin/rails runner 'puts Calendar::SessionTokenService.signing_key'` in ScaleDesk |
| `CHATWOOT_ORIGIN` | Address you open ScaleDesk at in the browser, e.g. `http://localhost:3000` |
| `CHATWOOT_ISSUER` | Exactly ScaleDesk's `FRONTEND_URL` (e.g. `http://0.0.0.0:3000`): it is the token issuer |
| `CHATWOOT_INTERNAL_URL` | optional. Where this server reaches ScaleDesk's API: `http://localhost:3000` natively, `http://host.docker.internal:3000` in Docker. Used to auto-fill Subject from the conversation (`additional_attributes.mail_subject`) |
| `CHATWOOT_API_TOKEN` | optional. `api_access_token` of a dedicated ScaleDesk service user. Kept server-side only: never sent to the browser or logged. Trade-off: any calendar agent can look up subjects of conversations that user can see. If either variable is unset, Subject stays blank (still editable) |
| `PORT` | optional, default `4001` |

In ScaleDesk set `CALENDAR_APP_URL` (e.g. `http://localhost:4001/`). See `.env.example`.

Database host by setup:
| Setup | Host in `DATABASE_URL` |
|---|---|
| Calendar run natively on Linux (Postgres native or ScaleDesk's published port) | `localhost` |
| Calendar in Docker | `host.docker.internal` and add `--add-host=host.docker.internal:host-gateway` (or `--network host` with `localhost`) |

## 3. Run
Natively on Linux:
```bash
cd frontend && npm ci && npm run build      # writes backend/public
cd ../backend && npm ci && npm run build
cp .env.example .env   # edit it
node --env-file=.env dist/main.js
```
Docker:
```bash
docker build -t scaledesk-calendar .
docker run --rm -p 4001:4001 --add-host=host.docker.internal:host-gateway \
  -e DATABASE_URL='postgres://scaledesk_app:<pw>@host.docker.internal:5432/scaledesk' \
  -e CHATWOOT_INTERNAL_URL=http://host.docker.internal:3000 -e CHATWOOT_API_TOKEN=<token> \
  -e CALENDAR_SIGNING_KEY=<key> -e CHATWOOT_ORIGIN=http://localhost:3000 -e CHATWOOT_ISSUER=http://0.0.0.0:3000 \
  scaledesk-calendar
```
If the app refuses tokens, `docker logs` / the console shows `Token rejected: <reason>` (issuer mismatch, signature mismatch, expired).

## 4. Mock data for testing (development only)
```bash
cd backend && npm run build
DATABASE_URL=... npm run seed:mock -- --account 1
```
Inserts about 10 bookings from three fake agents (re-running replaces them). Refuses to run when `NODE_ENV=production`.

## 5. Tests
Create the test database once (`SCALEDESK_DB_NAME=scaledesk_test ./db/init.sh`), then:
```bash
cd backend && TEST_DATABASE_URL=postgres://scaledesk_app:<pw>@localhost:5432/scaledesk_test npm test
cd frontend && npm test
```
The backend tests drop and recreate the tables of the **test** database; never point them at `scaledesk`.

## Database security notes
- All SQL is in `backend/src/entries/entries.repository.ts`, fixed text with `$1, $2…` parameters only; a test fails if SQL is built by string interpolation.
- The app uses one role, `scaledesk_app`, which owns the calendar tables (so it can migrate). It has no access to ScaleDesk's data. Before production consider separate migration and runtime roles.
- Database failures return a generic `503 Calendar storage is unavailable`; details go only to the server log (never tokens or parameters).
- Put TLS on the connection (`?sslmode=require`) if Postgres is ever on another host.
