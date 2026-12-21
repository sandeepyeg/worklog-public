import "server-only";

import { and, asc, eq, gte, lte } from "drizzle-orm";

import { getDb } from "@/db/client";
import { skipDays } from "@/db/schema";
import { isWeekend, type LogDate } from "@/lib/dates";
import type { Settings } from "@/server/services/settings";

export type SkipDay = { date: LogDate; reason: string | null };

export async function listSkipDays(from: LogDate, to?: LogDate): Promise<SkipDay[]> {
  return getDb()
    .select({ date: skipDays.date, reason: skipDays.reason })
    .from(skipDays)
    .where(to ? and(gte(skipDays.date, from), lte(skipDays.date, to)) : gte(skipDays.date, from))
    .orderBy(asc(skipDays.date));
}

export async function addSkipDays(dates: LogDate[], reason?: string) {
  if (!dates.length) return;
  await getDb()
    .insert(skipDays)
    .values(dates.map((date) => ({ date, reason: reason?.slice(0, 200) || null })))
    .onConflictDoNothing();
}

export async function removeSkipDay(date: LogDate) {
  await getDb().delete(skipDays).where(eq(skipDays.date, date));
}

/** Remove every skip day from `from` onward ("I'm back"). Returns how many were removed. */
export async function clearSkipDaysFrom(from: LogDate): Promise<number> {
  const removed = await getDb()
    .delete(skipDays)
    .where(gte(skipDays.date, from))
    .returning({ date: skipDays.date });
  return removed.length;
}

export async function isSkipDay(date: LogDate): Promise<boolean> {
  const [row] = await getDb()
    .select({ date: skipDays.date })
    .from(skipDays)
    .where(eq(skipDays.date, date));
  return Boolean(row);
}

/** A day that gets reminders and standups: not a skipped weekend, not a skip day. */
export async function isWorkday(date: LogDate, settings: Pick<Settings, "skipWeekends">) {
  if (settings.skipWeekends && isWeekend(date)) return false;
  return !(await isSkipDay(date));
}
