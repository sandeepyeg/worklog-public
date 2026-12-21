import "server-only";

import { sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { addDays, eachDay, todayLogDate, type LogDate } from "@/lib/dates";

export type AiUsage = {
  days: { date: LogDate; success: number; error: number }[];
  total: number;
  errors: number;
  avgMs: number | null;
  byPurpose: { purpose: string; count: number }[];
  byError: { code: string; count: number }[];
  /** Per model in the fallback chain: answered vs. failed (e.g. rate limited). */
  byModel: { model: string; success: number; error: number }[];
};

/** AI request metadata from ai_runs (never prompt or response text), for the last `days` days. */
export async function getAiUsage(timeZone: string, days = 14): Promise<AiUsage> {
  const db = getDb();
  const to = todayLogDate(timeZone);
  const from = addDays(to, -(days - 1));
  const localDay = sql`(created_at at time zone ${timeZone})::date`;
  const inRange = sql`${localDay} between ${from}::date and ${to}::date`;

  const [perDay, totals, byPurpose, byError, byModel] = await Promise.all([
    db.execute<{ date: string; success: number; error: number }>(sql`
      select ${localDay}::text as date,
             count(*) filter (where status = 'success')::int as success,
             count(*) filter (where status = 'error')::int as error
      from ai_runs where ${inRange} group by 1`),
    db.execute<{ total: number; errors: number; avg_ms: number | null }>(sql`
      select count(*)::int as total,
             count(*) filter (where status = 'error')::int as errors,
             round(avg(duration_ms) filter (where status = 'success'))::int as avg_ms
      from ai_runs where ${inRange}`),
    db.execute<{ purpose: string; count: number }>(sql`
      select purpose::text, count(*)::int as count from ai_runs where ${inRange}
      group by 1 order by 2 desc`),
    db.execute<{ code: string; count: number }>(sql`
      select coalesce(error_code, 'unknown') as code, count(*)::int as count from ai_runs
      where ${inRange} and status = 'error' group by 1 order by 2 desc`),
    db.execute<{ model: string; success: number; error: number }>(sql`
      select model,
             count(*) filter (where status = 'success')::int as success,
             count(*) filter (where status = 'error')::int as error
      from ai_runs where ${inRange} group by 1 order by 2 desc, 3 desc`),
  ]);

  const byDate = new Map(perDay.map((d) => [d.date, d]));
  return {
    days: eachDay(from, to).map((date) => ({
      date,
      success: byDate.get(date)?.success ?? 0,
      error: byDate.get(date)?.error ?? 0,
    })),
    total: totals[0]?.total ?? 0,
    errors: totals[0]?.errors ?? 0,
    avgMs: totals[0]?.avg_ms ?? null,
    byPurpose: [...byPurpose],
    byError: [...byError],
    byModel: [...byModel],
  };
}
