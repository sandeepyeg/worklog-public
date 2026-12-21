import { addDays, dayOfWeek, endOfMonth, isLogDate, type LogDate } from "@/lib/dates";

// Due dates in to-dos, parsed without AI. Relative to the day the note was written.
//
//   by today / by eod / tonight     → that day
//   by tomorrow                     → next day
//   by friday / due fri             → next Friday (that day if it is Friday)
//   by eow / end of week            → this week's Friday
//   by next week                    → next Monday
//   by eom / end of month           → last day of the month
//   by oct 15 / by 15 oct / by 2026-10-15

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const DAY_WORDS = String.raw`today|tonight|tomorrow|eod|eow|eom|end of (?:the )?(?:day|week|month)|next week|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*`;
const DUE_RE = new RegExp(
  String.raw`\b(?:by|due|before|until)\s+(?:(?:this|the)\s+)?(${DAY_WORDS})\b`,
  "i",
);
const TONIGHT_RE = /\btonight\b/i;

function nextWeekday(from: LogDate, index: number): LogDate {
  return addDays(from, (index - dayOfWeek(from) + 7) % 7);
}

function monthDay(month: number, day: number, from: LogDate): LogDate | null {
  const year = Number(from.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, "0");
  let date = `${year}-${pad(month + 1)}-${pad(day)}`;
  if (!isLogDate(date)) return null;
  if (date < from) date = `${year + 1}-${pad(month + 1)}-${pad(day)}`; // "by jan 5" in December
  return isLogDate(date) ? date : null;
}

function resolve(phrase: string, from: LogDate): LogDate | null {
  const value = phrase.toLowerCase().replace(/\s+/g, " ").trim();
  if (["today", "tonight", "eod", "end of day", "end of the day"].includes(value)) return from;
  if (value === "tomorrow") return addDays(from, 1);
  if (["eow", "end of week", "end of the week"].includes(value)) {
    const day = dayOfWeek(from);
    return day === 6 || day === 0 ? nextWeekday(addDays(from, 1), 5) : nextWeekday(from, 5);
  }
  if (["eom", "end of month", "end of the month"].includes(value)) return endOfMonth(from);
  if (value === "next week") return nextWeekday(addDays(from, 1), 1);
  if (isLogDate(value)) return value;

  const weekday = WEEKDAYS.findIndex((d) => value.startsWith(d));
  if (weekday !== -1 && /^[a-z]+$/.test(value)) return nextWeekday(from, weekday);

  const monthFirst = /^([a-z]+)\.?\s+(\d{1,2})/.exec(value);
  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)/.exec(value);
  const [monthName, dayText] = monthFirst
    ? [monthFirst[1], monthFirst[2]]
    : dayFirst
      ? [dayFirst[2], dayFirst[1]]
      : [];
  if (monthName && dayText) {
    const month = MONTHS.findIndex((m) => monthName.startsWith(m));
    if (month !== -1) return monthDay(month, Number(dayText), from);
  }
  return null;
}

/** The due date mentioned in a to-do, or null. `from` is the day the note was written. */
export function parseDueDate(text: string, from: LogDate): LogDate | null {
  const match = DUE_RE.exec(text);
  if (match) return resolve(match[1], from);
  if (TONIGHT_RE.test(text)) return from;
  return null;
}
