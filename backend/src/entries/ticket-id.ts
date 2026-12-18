const MAX_TICKET_ID = 2_147_483_647; // largest conversation id Chatwoot can store

/**
 * A ticket id is a Chatwoot conversation id: a whole number. One leading "#" is ignored.
 * Returns the digits, or null if the value is not a valid ticket id.
 */
export function normalizeTicketId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.trim().replace(/^#/, '');
  if (!/^\d{1,10}$/.test(digits) || Number(digits) < 1 || Number(digits) > MAX_TICKET_ID) return null;
  return String(Number(digits)); // drops leading zeros
}
