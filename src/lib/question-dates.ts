import {
  addDays,
  endOfMonth,
  isLogDate,
  startOfMonth,
  startOfWeek,
  type LogDate,
} from "@/lib/dates";

export type DateRange = { from: LogDate; to: LogDate };

/** Common explicit periods, interpreted in the user's local calendar. */
export function questionDateRange(question: string, today: LogDate): DateRange | undefined {
  const dates = question.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (dates?.length && dates.length <= 2 && dates.every(isLogDate)) {
    const [from, to = from] = dates;
    if (from <= to) return { from, to };
    return undefined;
  }
  if (/\b(last|previous) month\b/i.test(question)) {
    const day = addDays(startOfMonth(today), -1);
    return { from: startOfMonth(day), to: endOfMonth(day) };
  }
  if (/\bthis month\b/i.test(question)) return { from: startOfMonth(today), to: today };
  if (/\b(last|previous) week\b/i.test(question)) {
    const to = addDays(startOfWeek(today), -1);
    return { from: addDays(to, -6), to };
  }
  if (/\bthis week\b/i.test(question)) return { from: startOfWeek(today), to: today };
  if (/\byesterday\b/i.test(question)) {
    const day = addDays(today, -1);
    return { from: day, to: day };
  }
  if (/\btoday\b/i.test(question)) return { from: today, to: today };
  return undefined;
}
