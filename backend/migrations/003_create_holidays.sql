CREATE TABLE calendar_holidays (
  id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      integer      NOT NULL,
  name            varchar(200) NOT NULL CHECK (char_length(btrim(name)) > 0),
  start_date      date         NOT NULL,
  end_date        date         NOT NULL,
  created_by      integer      NOT NULL,
  created_by_name text         NOT NULL CHECK (char_length(created_by_name) BETWEEN 1 AND 255),
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT calendar_holidays_end_not_before_start CHECK (end_date >= start_date),
  CONSTRAINT calendar_holidays_max_366_days CHECK (end_date - start_date <= 365)
);

CREATE INDEX calendar_holidays_account_dates_idx ON calendar_holidays (account_id, start_date, end_date);

CREATE TABLE calendar_holiday_agents (
  holiday_id uuid    NOT NULL REFERENCES calendar_holidays (id) ON DELETE CASCADE,
  agent_id   integer NOT NULL,
  agent_name text    NOT NULL CHECK (char_length(agent_name) BETWEEN 1 AND 255),
  PRIMARY KEY (holiday_id, agent_id)
);
