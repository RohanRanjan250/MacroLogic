/**
 * The app's single source of truth for "what calendar date is this" —
 * everywhere that needs a YYYY-MM-DD string (today, log keys, week
 * boundaries, streaks) must use this, never `date.toISOString().split('T')[0]`.
 *
 * toISOString() converts to UTC first, which silently shifts the calendar
 * date by a day for anyone not in UTC, depending on their timezone and the
 * time of day — e.g. for a user ahead of UTC, "today" can compute as
 * tomorrow for part of the day, making tomorrow's dashboard column appear
 * unlocked. This uses the device's local date components instead, so the
 * date always matches what the user's calendar actually says.
 */
export function localDateStr(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
