import "server-only";

import { and, asc, desc, eq, gte, lte } from "drizzle-orm";

import { getDb } from "@/db/client";
import { reports } from "@/db/schema";
import {
  addDays,
  eachDay,
  endOfMonth,
  formatLogDate,
  startOfMonth,
  startOfWeek,
  type LogDate,
} from "@/lib/dates";
import { sectionsToMarkdown } from "@/lib/markdown";
import { generateJsonWithModel } from "@/server/ai/gemini";
import {
  monthlyPrompt,
  monthlySchema,
  reviewPrompt,
  reviewSchema,
  standupPrompt,
  standupSchema,
  weeklyPrompt,
  weeklySchema,
} from "@/server/ai/prompts";
import { listOpenActionItems } from "@/server/services/action-items";
import { ensureDailyLog, listDailyLogs, type DailyLog } from "@/server/services/daily-logs";
import { findLatestLogDateBefore, listEntriesBetween } from "@/server/services/entries";
import { getSettings } from "@/server/services/settings";

export type ReportType = "standup" | "weekly" | "monthly" | "review";

export type Report = {
  id: string;
  type: ReportType;
  periodStart: LogDate;
  periodEnd: LogDate;
  contentMd: string;
  status: "draft" | "approved";
  generatedAt: Date;
};

const reportColumns = {
  id: reports.id,
  type: reports.type,
  periodStart: reports.periodStart,
  periodEnd: reports.periodEnd,
  contentMd: reports.contentMd,
  status: reports.status,
  generatedAt: reports.generatedAt,
};

/** Thrown when there is nothing to report on; callers can skip quietly. */
export class NothingToReportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NothingToReportError";
  }
}

export const REPORT_TITLES: Record<ReportType, string> = {
  standup: "Standup",
  weekly: "Weekly summary",
  monthly: "Monthly wins",
  review: "Performance review",
};

export function reportTitle(report: Pick<Report, "type" | "periodStart" | "periodEnd">) {
  if (report.type === "standup") return `Standup · ${formatLogDate(report.periodStart)}`;
  if (report.type === "review") {
    const short = { month: "short", year: "numeric" } as const;
    return `Review · ${formatLogDate(report.periodStart, short)} – ${formatLogDate(report.periodEnd, short)}`;
  }
  if (report.type === "monthly") {
    return `Monthly wins · ${formatLogDate(report.periodStart, { month: "long", year: "numeric" })}`;
  }
  const short = { month: "short", day: "numeric" } as const;
  return `Week of ${formatLogDate(report.periodStart, short)} – ${formatLogDate(report.periodEnd, short)}`;
}

async function saveReport(
  type: ReportType,
  periodStart: LogDate,
  periodEnd: LogDate,
  contentMd: string,
  /** The model that wrote it (from the fallback chain). */
  model: string,
) {
  const values = {
    periodEnd,
    contentMd,
    status: "draft" as const,
    model,
    generatedAt: new Date(),
    editedAt: null,
  };
  const [report] = await getDb()
    .insert(reports)
    .values({ type, periodStart, ...values })
    .onConflictDoUpdate({ target: [reports.type, reports.periodStart], set: values })
    .returning(reportColumns);
  return report;
}

/** Daily logs for each day in the range that has notes (writing any that are missing). */
async function logsForRange(from: LogDate, to: LogDate): Promise<DailyLog[]> {
  const days = new Set((await listEntriesBetween(from, to)).map((e) => e.logDate));
  const logs: DailyLog[] = [];
  for (const day of eachDay(from, to)) {
    if (!days.has(day)) continue;
    const log = await ensureDailyLog(day);
    if (log) logs.push(log);
  }
  return logs;
}

export async function generateStandup(today: LogDate): Promise<Report> {
  const settings = await getSettings();
  const previousDay = await findLatestLogDateBefore(today, addDays(today, -14));
  if (!previousDay)
    throw new NothingToReportError("No notes in the last two weeks to build a standup from.");

  const previousLog = await ensureDailyLog(previousDay);
  const openItems = await listOpenActionItems();
  const { data: result, model } = await generateJsonWithModel({
    purpose: "standup",
    schema: standupSchema,
    ...standupPrompt({
      previousDay,
      previousLog: previousLog?.contentMd ?? "",
      openActionItems: openItems.map((i) =>
        !i.dueDate
          ? i.text
          : i.dueDate < today
            ? `${i.text} (overdue, was due ${i.dueDate})`
            : i.dueDate === today
              ? `${i.text} (due today)`
              : `${i.text} (due ${i.dueDate})`,
      ),
      settings,
    }),
  });

  const contentMd = sectionsToMarkdown([
    { title: "Yesterday", items: result.yesterday },
    { title: "Today", items: result.today },
    { title: "Blockers", items: result.blockers.length ? result.blockers : ["None"] },
  ]);
  return saveReport("standup", today, today, contentMd, model);
}

/** Weekly summary for the week (Monday–`upTo`) containing `upTo`. */
export async function generateWeekly(upTo: LogDate): Promise<Report> {
  const settings = await getSettings();
  const periodStart = startOfWeek(upTo);
  const [logs, entries] = await Promise.all([
    logsForRange(periodStart, upTo),
    listEntriesBetween(periodStart, upTo),
  ]);
  if (!logs.length) throw new NothingToReportError("No notes this week yet.");

  const byTag = new Map<string, string[]>();
  for (const entry of entries) {
    for (const tag of entry.tags)
      byTag.set(tag, [...(byTag.get(tag) ?? []), entry.polishedText ?? entry.rawText]);
  }
  const projects = [...byTag].map(([tag, notes]) => ({ tag, notes: notes.slice(0, 15) }));

  const { data: result, model } = await generateJsonWithModel({
    purpose: "weekly",
    schema: weeklySchema,
    ...weeklyPrompt({
      periodStart,
      periodEnd: upTo,
      logs: [...logs].reverse(),
      projects,
      settings,
    }),
  });
  const contentMd = sectionsToMarkdown(
    [
      { title: "Highlights", items: result.highlights },
      {
        title: "By project",
        // Only projects that really appear in the notes.
        items: result.byProject
          .map((p) => ({ ...p, project: p.project.replace(/^#/, "").toLowerCase() }))
          .filter((p) => byTag.has(p.project))
          .map((p) => `**#${p.project}**: ${p.summary}`),
      },
      { title: "Blockers", items: result.blockers },
      { title: "Next week", items: result.nextWeek },
    ],
    result.summary,
  );
  return saveReport("weekly", periodStart, upTo, contentMd, model);
}

/** Monthly wins for the whole month containing `day`. */
export async function generateMonthly(day: LogDate): Promise<Report> {
  const settings = await getSettings();
  const periodStart = startOfMonth(day);
  const periodEnd = endOfMonth(day);
  const [logs, entries] = await Promise.all([
    logsForRange(periodStart, periodEnd),
    listEntriesBetween(periodStart, periodEnd),
  ]);
  if (!logs.length) throw new NothingToReportError("No notes this month yet.");

  const { data: result, model } = await generateJsonWithModel({
    purpose: "monthly",
    schema: monthlySchema,
    ...monthlyPrompt({
      month: formatLogDate(periodStart, { month: "long", year: "numeric" }),
      logs: [...logs].reverse(),
      winEntries: entries.filter((e) => e.kind === "win").map((e) => e.polishedText ?? e.rawText),
      settings,
    }),
  });
  const contentMd = sectionsToMarkdown(
    [
      { title: "Wins", items: result.wins },
      { title: "Also notable", items: result.alsoNotable },
    ],
    result.summary,
  );
  return saveReport("monthly", periodStart, periodEnd, contentMd, model);
}

/**
 * A self-review draft for a period (e.g. a quarter): monthly wins, win notes,
 * and as many daily logs as fit, newest first.
 */
export async function generateReview(from: LogDate, to: LogDate): Promise<Report> {
  if (to < from) throw new NothingToReportError("The end date is before the start date.");
  const settings = await getSettings();
  const [logs, entries, monthly] = await Promise.all([
    listDailyLogs(from, to),
    listEntriesBetween(from, to),
    getDb()
      .select(reportColumns)
      .from(reports)
      .where(
        and(
          eq(reports.type, "monthly"),
          gte(reports.periodStart, startOfMonth(from)),
          lte(reports.periodStart, to),
        ),
      )
      .orderBy(asc(reports.periodStart)),
  ]);
  if (!logs.length && !entries.length) throw new NothingToReportError("No notes in that period.");

  // Daily logs, or raw notes for days without one, within a size budget.
  let budget = 80_000;
  const daily: { logDate: LogDate; contentMd: string }[] = [];
  const logDays = new Set(logs.map((l) => l.logDate));
  const rawByDay = new Map<LogDate, string[]>();
  for (const e of entries)
    if (!logDays.has(e.logDate))
      rawByDay.set(e.logDate, [
        ...(rawByDay.get(e.logDate) ?? []),
        `- ${e.polishedText ?? e.rawText}`,
      ]);
  const days = [
    ...logs.map((l) => ({ logDate: l.logDate, contentMd: l.contentMd })),
    ...[...rawByDay].map(([logDate, lines]) => ({ logDate, contentMd: lines.join("\n") })),
  ].sort((a, b) => b.logDate.localeCompare(a.logDate));
  for (const day of days) {
    budget -= day.contentMd.length;
    if (budget < 0) break;
    daily.push(day);
  }

  const short = { month: "short", day: "numeric", year: "numeric" } as const;
  const { data: result, model } = await generateJsonWithModel({
    purpose: "review",
    schema: reviewSchema,
    ...reviewPrompt({
      periodLabel: `${formatLogDate(from, short)} to ${formatLogDate(to, short)}`,
      monthlyWins: monthly.map((m) => ({
        label: formatLogDate(m.periodStart, { month: "long", year: "numeric" }),
        contentMd: m.contentMd,
      })),
      winEntries: entries.filter((e) => e.kind === "win").map((e) => e.polishedText ?? e.rawText),
      logs: daily.reverse(),
      settings,
    }),
  });

  const contentMd = sectionsToMarkdown(
    [
      { title: "Key accomplishments", items: result.accomplishments },
      { title: "Impact", items: result.impact },
      { title: "Collaboration and leadership", items: result.collaboration },
      { title: "Growth", items: result.growth },
      { title: "Goals for next period", items: result.nextGoals },
    ],
    result.summary,
  );
  return saveReport("review", from, to, contentMd, model);
}

export async function getReportById(id: string): Promise<Report | null> {
  const [report] = await getDb().select(reportColumns).from(reports).where(eq(reports.id, id));
  return report ?? null;
}

/** Replace a report's content (used by rewrites). */
export async function updateReportContent(
  id: string,
  contentMd: string,
  model: string,
): Promise<Report | null> {
  const [report] = await getDb()
    .update(reports)
    .set({ contentMd, model, generatedAt: new Date() })
    .where(eq(reports.id, id))
    .returning(reportColumns);
  return report ?? null;
}

export async function listReports(type?: ReportType, limit = 30): Promise<Report[]> {
  return getDb()
    .select(reportColumns)
    .from(reports)
    .where(type ? eq(reports.type, type) : undefined)
    .orderBy(desc(reports.periodStart), desc(reports.generatedAt))
    .limit(limit);
}

export async function getReport(type: ReportType, periodStart: LogDate): Promise<Report | null> {
  const [report] = await getDb()
    .select(reportColumns)
    .from(reports)
    .where(and(eq(reports.type, type), eq(reports.periodStart, periodStart)));
  return report ?? null;
}
