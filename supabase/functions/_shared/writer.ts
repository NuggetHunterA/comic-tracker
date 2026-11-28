// When to ask Metron (again) for an issue's credits (writer and main artist), shared by the app
// and the metron Edge Function. Metron mostly credits around the release day, so an empty answer
// before then is not final.

export const WRITER_RETRY_DAYS = 7;
// After this many days past release, an issue without the credit is left alone.
export const WRITER_GIVE_UP_DAYS = 90;

export interface WriterState {
  writer: string | null;
  writer_synced_at: string | null;
  store_date: string | null;
}

export interface CreditsState extends WriterState {
  artist?: string | null;
  artist_synced_at?: string | null;
}

const DAY_MS = 86_400_000;
const dayOf = (iso: string) => iso.slice(0, 10);

/** Berlin calendar day, YYYY-MM-DD, the day the app counts in. */
export const berlinDay = (now = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);

/**
 * True when one credit is worth looking up: never asked yet; asked before release and the
 * release day has come; or still empty a week after the last try (until 90 days past release).
 */
function creditDue(name: string | null | undefined, syncedAt: string | null | undefined, storeDate: string | null, now: Date): boolean {
  if (name) return false;
  if (!syncedAt) return true;
  const today = berlinDay(now);
  const store = storeDate ? dayOf(storeDate) : null;
  if (store && store > today) return false;
  if (store && dayOf(syncedAt) < store) return true;
  if (store && Date.parse(`${store}T00:00:00Z`) < now.getTime() - WRITER_GIVE_UP_DAYS * DAY_MS) return false;
  return Date.parse(syncedAt) < now.getTime() - WRITER_RETRY_DAYS * DAY_MS;
}

export function writerDue(issue: WriterState, now = new Date()): boolean {
  return creditDue(issue.writer, issue.writer_synced_at, issue.store_date, now);
}

export function artistDue(issue: CreditsState, now = new Date()): boolean {
  return creditDue(issue.artist, issue.artist_synced_at, issue.store_date, now);
}

/** One Metron call answers both, so ask when either the writer or the artist is due. */
export function creditsDue(issue: CreditsState, now = new Date()): boolean {
  return writerDue(issue, now) || artistDue(issue, now);
}
