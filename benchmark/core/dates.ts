// Calendar arithmetic on UTC dates. The benchmark has one fixed "today" so
// that relative-date tasks ("the last two weeks") have one correct answer.

export const TODAY = "2026-11-17"; // a Tuesday
export const NOW = `${TODAY}T09:00:00Z`;

const DAY_MS = 86_400_000;

export function toDate(day: string): Date {
  return new Date(day.length === 10 ? `${day}T00:00:00Z` : day);
}

export function isoDay(date: Date | string): string {
  return (typeof date === "string" ? toDate(date) : date).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return isoDay(new Date(toDate(day).getTime() + n * DAY_MS));
}

export function diffDays(a: string, b: string): number {
  return Math.round((toDate(isoDay(a)).getTime() - toDate(isoDay(b)).getTime()) / DAY_MS);
}

/** ISO timestamp at a given hour (UTC) of a day. */
export function at(day: string, hour: number, minute = 0): string {
  return `${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`;
}

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const dow = (toDate(day).getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function monthEnd(day: string): string {
  const d = toDate(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(isoDay(d), -1);
}

export function addMonths(day: string, n: number): string {
  const d = toDate(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + n);
  return isoDay(d);
}

export const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/**
 * Days on which the fixture places no dated activity. They are the days a
 * reasonable reading of "the last N days" may or may not include (today,
 * yesterday, and both candidates for the lower bound), so every reasonable
 * reading gives the same count.
 */
export const BOUNDARY_OFFSETS = [0, 1, 7, 8, 14, 15, 30, 31, 60, 61];

export function isBoundaryDay(day: string): boolean {
  const back = diffDays(TODAY, day);
  return BOUNDARY_OFFSETS.includes(back) || BOUNDARY_OFFSETS.includes(-back);
}

export function plusMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString().replace(".000Z", "Z");
}
