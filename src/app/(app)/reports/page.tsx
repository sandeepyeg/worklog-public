import type { Metadata } from "next";

import { reportFiltersSchema } from "@/lib/report-filters";
import { listReportsPage } from "@/server/services/report-pages";
import { ReportsView } from "@/components/reports/reports-view";
import {
  addDays,
  endOfMonth,
  formatLogDate,
  formatTime,
  todayLogDate,
  toLogDate,
  type LogDate,
} from "@/lib/dates";
import { isAiConfigured } from "@/server/ai/gemini";
import { requireUser } from "@/server/session";
import { getReportById, reportTitle } from "@/server/services/reports";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "Reports" };

/** Preset periods for review drafts: this/last quarter, last 6 months, this year. */
function reviewRanges(today: LogDate) {
  const year = Number(today.slice(0, 4));
  const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3);
  const quarterStart = (y: number, q: number) => `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`;
  const quarterEnd = (y: number, q: number) =>
    endOfMonth(`${y}-${String(q * 3 + 3).padStart(2, "0")}-01`);
  const [lastY, lastQ] = quarter === 0 ? [year - 1, 3] : [year, quarter - 1];
  const thisQuarter = {
    label: `This quarter (Q${quarter + 1} ${year})`,
    from: quarterStart(year, quarter),
    to: today,
  };
  const lastQuarter = {
    label: `Last quarter (Q${lastQ + 1} ${lastY})`,
    from: quarterStart(lastY, lastQ),
    to: quarterEnd(lastY, lastQ),
  };
  const rest = [
    { label: "Last 6 months", from: addDays(today, -182), to: today },
    { label: `This year (${year})`, from: `${year}-01-01`, to: today },
  ];
  // Early in a quarter, last quarter is the useful default.
  const earlyInQuarter = today < addDays(thisQuarter.from, 30);
  return earlyInQuarter ? [lastQuarter, thisQuarter, ...rest] : [thisQuarter, lastQuarter, ...rest];
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requireUser();
  const filters = reportFiltersSchema.parse(await searchParams);
  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  const [result, selectedReport] = await Promise.all([
    listReportsPage(filters, today),
    filters.selected ? getReportById(filters.selected) : null,
  ]);
  const card = (r: NonNullable<typeof selectedReport>) => ({
    id: r.id,
    type: r.type,
    title: reportTitle(r),
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    contentMd: r.contentMd,
    generated: `${formatLogDate(toLogDate(r.generatedAt, timezone), { month: "short", day: "numeric" })} at ${formatTime(r.generatedAt, timezone)}`,
  });

  return (
    <>
      <ReportsView
        today={todayLogDate(timezone)}
        aiConfigured={isAiConfigured()}
        reviewRanges={reviewRanges(todayLogDate(timezone))}
        reports={result.reports.map(card)}
        filters={result.filters}
        counts={result.counts}
        total={result.total}
        totalPages={result.totalPages}
        selectedReport={selectedReport ? card(selectedReport) : null}
      />
    </>
  );
}
