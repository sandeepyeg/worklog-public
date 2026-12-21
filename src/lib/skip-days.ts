import { addDays, dayOfWeek, eachDay, isLogDate, type LogDate } from "@/lib/dates";

// Skip-day commands for the bot, parsed without AI:
//
//   off / off today            → today
//   off tomorrow               → tomorrow
//   off friday / off on friday → the next Friday (today if it is Friday)
//   off 2026-10-12             → that date
//   off until monday           → today through Sunday (back on Monday)
//   off 3 days                 → today and the next two days
//   back / i'm back            → cancel skip days from today on

export type SkipCommand = { type: "off"; dates: LogDate[] } | { type: "back" };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MAX_DAYS = 60;

/** Resolve "today", "tomorrow", a weekday name (next occurrence, today included), or YYYY-MM-DD. */
function resolveDay(word: string, today: LogDate): LogDate | null {
  const value = word.trim().toLowerCase();
  if (value === "today") return today;
  if (value === "tomorrow") return addDays(today, 1);
  if (isLogDate(value)) return value;
  const index = WEEKDAYS.findIndex((d) => d === value || d.slice(0, 3) === value);
  if (index === -1) return null;
  return addDays(today, (index - dayOfWeek(today) + 7) % 7);
}

export function parseSkipCommand(text: string, today: LogDate): SkipCommand | null {
  const value = text
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "");

  if (/^(i'?m |i am )?back$/.test(value)) return { type: "back" };
  const off = /^off(?:\s+(.*))?$/.exec(value); // "off" as its own word, not "office…"
  if (!off) return null;

  const rest = (off[1] ?? "").trim();
  if (!rest || rest === "today") return { type: "off", dates: [today] };

  const until = /^(?:until|till|til)\s+(\S+)$/.exec(rest);
  if (until) {
    let back = resolveDay(until[1], today);
    if (!back) return null;
    if (back <= today) back = addDays(back, 7); // "off until friday" on a Friday means next week
    const last = addDays(back, -1);
    const dates = eachDay(today, last).slice(0, MAX_DAYS);
    return { type: "off", dates };
  }

  const count = /^(?:for\s+)?(\d{1,2})\s+days?$/.exec(rest);
  if (count) {
    const n = Math.min(Number(count[1]), MAX_DAYS);
    if (n < 1) return null;
    return { type: "off", dates: eachDay(today, addDays(today, n - 1)) };
  }

  const single = /^(?:on\s+)?(\S+)$/.exec(rest);
  if (single) {
    const day = resolveDay(single[1], today);
    if (!day || day < today) return null;
    return { type: "off", dates: [day] };
  }

  return null;
}
