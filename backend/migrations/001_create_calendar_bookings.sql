CREATE TABLE calendar_bookings (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    integer     NOT NULL,
  agent_id      integer     NOT NULL,
  agent_name    text        NOT NULL CHECK (char_length(agent_name) BETWEEN 1 AND 255),
  ticket_id     varchar(100) NOT NULL CHECK (char_length(btrim(ticket_id)) > 0),
  subject       varchar(200) NOT NULL CHECK (char_length(btrim(subject)) > 0),
  customer_name varchar(200) NOT NULL CHECK (char_length(btrim(customer_name)) > 0),
  company_name  varchar(200) NOT NULL CHECK (char_length(btrim(company_name)) > 0),
  description   text        NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT calendar_bookings_end_after_start CHECK (ends_at > starts_at),
  CONSTRAINT calendar_bookings_max_24h CHECK (ends_at - starts_at <= interval '24 hours')
);

CREATE INDEX calendar_bookings_account_starts_idx ON calendar_bookings (account_id, starts_at);
