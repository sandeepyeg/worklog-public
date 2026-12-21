// Date helpers. Timestamps are stored in UTC; a "log date" is the calendar day
// (YYYY-MM-DD) in the user's time zone. Pure functions, safe on client and server.

/** A calendar day in the user's time zone, formatted YYYY-MM-DD. */
export type LogDate = string;

const LOG_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_OF_DAY_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** True for a 24h "HH:MM" string such as "09:30". */
export function isTimeOfDay(value: string): boolean {
  return TIME_OF_DAY_RE.test(value);
}

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isLogDate(value: string): boolean {
  const match = LOG_DATE_RE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The log date an instant falls on in the given time zone. */
export function toLogDate(instant: Date, timeZone: string): LogDate {
  const parts = dayFormatter(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * 24h "HH:MM" for an instant in the given time zone. Digits only, so server and
 * browser render identical text (no locale-specific spaces or AM/PM).
 */
export function formatTime(instant: Date, timeZone: string): string {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    timeFormatters.set(timeZone, formatter);
  }
  return formatter.format(instant);
}

/** Today's log date in the given time zone. */
export function todayLogDate(timeZone: string, now: Date = new Date()): LogDate {
  return toLogDate(now, timeZone);
}

/** Calendar arithmetic on a log date (no time zone involved). */
export function addDays(logDate: LogDate, days: number): LogDate {
  const [y, m, d] = logDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Day of week for a log date: 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(logDate: LogDate): number {
  const [y, m, d] = logDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Human-readable label for a log date, e.g. "Tuesday, September 30". */
export function formatLogDate(
  logDate: LogDate,
  options: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" },
): string {
  const [y, m, d] = logDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Minutes since midnight for "HH:MM". */
export function minutesOfDay(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Monday of the week containing the log date. */
export function startOfWeek(logDate: LogDate): LogDate {
  const offset = (dayOfWeek(logDate) + 6) % 7; // Monday = 0
  return addDays(logDate, -offset);
}

export function startOfMonth(logDate: LogDate): LogDate {
  return `${logDate.slice(0, 7)}-01`;
}

export function endOfMonth(logDate: LogDate): LogDate {
  const [y, m] = logDate.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function isWeekend(logDate: LogDate): boolean {
  const day = dayOfWeek(logDate);
  return day === 0 || day === 6;
}

/** Every log date from `from` to `to`, inclusive. */
export function eachDay(from: LogDate, to: LogDate): LogDate[] {
  const days: LogDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}
