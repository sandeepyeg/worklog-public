import "server-only";

import { and, count, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { reports } from "@/db/schema";
import { addDays, endOfMonth, isLogDate, startOfMonth } from "@/lib/dates";
import { REPORT_PAGE_SIZE, reportFiltersSchema } from "@/lib/report-filters";

export async function listReportsPage(raw: unknown, todayInput: string) {
  const filters = reportFiltersSchema.parse(raw);
  const today = z.string().refine(isLogDate).parse(todayInput);
  const monthStart = startOfMonth(today);
  const previousMonth = addDays(monthStart, -1);
  const from =
    filters.period === "month"
      ? monthStart
      : filters.period === "last-month"
        ? startOfMonth(previousMonth)
        : filters.period === "year"
          ? `${today.slice(0, 4)}-01-01`
          : undefined;
  const to = filters.period === "last-month" ? endOfMonth(previousMonth) : today;
  const period = from ? and(gte(reports.periodEnd, from), lte(reports.periodStart, to)) : undefined;
  const db = getDb();
  const grouped = await db
    .select({ type: reports.type, count: count() })
    .from(reports)
    .where(period)
    .groupBy(reports.type);
  const counts = { all: 0, standup: 0, weekly: 0, monthly: 0, review: 0 };
  for (const group of grouped) {
    counts[group.type] = group.count;
    counts.all += group.count;
  }
  const total = counts[filters.type];
  const totalPages = Math.max(1, Math.ceil(total / REPORT_PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const rows = await db
    .select()
    .from(reports)
    .where(and(period, filters.type === "all" ? undefined : eq(reports.type, filters.type)))
    .orderBy(desc(reports.periodStart), desc(reports.generatedAt), desc(reports.id))
    .limit(REPORT_PAGE_SIZE)
    .offset((page - 1) * REPORT_PAGE_SIZE);
  return { reports: rows, counts, total, totalPages, page, filters: { ...filters, page } };
}
