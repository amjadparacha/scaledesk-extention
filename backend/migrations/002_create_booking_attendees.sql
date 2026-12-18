CREATE TABLE calendar_booking_attendees (
  booking_id uuid    NOT NULL REFERENCES calendar_bookings (id) ON DELETE CASCADE,
  agent_id   integer NOT NULL,
  agent_name text    NOT NULL CHECK (char_length(agent_name) BETWEEN 1 AND 255),
  PRIMARY KEY (booking_id, agent_id)
);

CREATE INDEX calendar_booking_attendees_agent_idx ON calendar_booking_attendees (agent_id);
