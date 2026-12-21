import "server-only";

import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { dailyLogs } from "@/db/schema";
import type { LogDate } from "@/lib/dates";
import { sectionsToMarkdown } from "@/lib/markdown";
import { generateJsonWithModel } from "@/server/ai/gemini";
import { dailyLogPrompt, dailyLogSchema } from "@/server/ai/prompts";
import { listEntriesForDate, type Entry } from "@/server/services/entries";
import { getSettings } from "@/server/services/settings";

// The AI-written daily log is a separate, editable draft. Raw entries are never
// modified by it.

export const dailyLogContentSchema = z.string().trim().min(1, "The log is empty").max(20_000);

const logColumns = {
  id: dailyLogs.id,
  logDate: dailyLogs.logDate,
  contentMd: dailyLogs.contentMd,
  status: dailyLogs.status,
  model: dailyLogs.model,
  generatedAt: dailyLogs.generatedAt,
  editedAt: dailyLogs.editedAt,
  entryIdsUsed: dailyLogs.entryIdsUsed,
};

export type DailyLog = {
  id: string;
  logDate: LogDate;
  contentMd: string;
  status: "draft" | "approved";
  model: string | null;
  generatedAt: Date;
  editedAt: Date | null;
  entryIdsUsed: string[];
};

export class NoEntriesError extends Error {
  constructor() {
    super("There are no notes for that day yet.");
    this.name = "NoEntriesError";
  }
}

export async function getDailyLog(logDate: LogDate): Promise<DailyLog | null> {
  const [log] = await getDb()
    .select(logColumns)
    .from(dailyLogs)
    .where(eq(dailyLogs.logDate, logDate));
  return log ?? null;
}

export async function listDailyLogs(from: LogDate, to: LogDate): Promise<DailyLog[]> {
  return getDb()
    .select(logColumns)
    .from(dailyLogs)
    .where(and(gte(dailyLogs.logDate, from), lte(dailyLogs.logDate, to)))
    .orderBy(desc(dailyLogs.logDate));
}

/** True when notes were added, edited, or removed after the log was written. */
export function isDailyLogStale(log: DailyLog, entries: Pick<Entry, "id" | "editedAt">[]): boolean {
  const used = new Set(log.entryIdsUsed);
  if (entries.length !== used.size) return true;
  return entries.some(
    (e) => !used.has(e.id) || (e.editedAt !== null && e.editedAt > log.generatedAt),
  );
}

/** Write (or rewrite) the draft for a day from its entries. */
export async function generateDailyLog(logDate: LogDate): Promise<DailyLog> {
  const entries = await listEntriesForDate(logDate);
  if (entries.length === 0) throw new NoEntriesError();
  const settings = await getSettings();

  const { data: result, model } = await generateJsonWithModel({
    purpose: "daily_log",
    schema: dailyLogSchema,
    ...dailyLogPrompt({ logDate, entries, settings }),
  });

  const contentMd = sectionsToMarkdown([
    { title: "Done", items: result.done },
    { title: "Meetings", items: result.meetings },
    { title: "Blockers", items: result.blockers },
    { title: "Action items", items: result.actionItems, checklist: true },
  ]);

  const values = {
    contentMd: contentMd || "_Nothing to summarise._",
    status: "draft" as const,
    model,
    generatedAt: new Date(),
    editedAt: null,
    entryIdsUsed: entries.map((e) => e.id),
  };

  const [log] = await getDb()
    .insert(dailyLogs)
    .values({ logDate, ...values })
    .onConflictDoUpdate({ target: dailyLogs.logDate, set: values })
    .returning(logColumns);
  return log;
}

/** The day's log, generating it if it is missing or out of date. Null when there are no notes. */
export async function ensureDailyLog(logDate: LogDate): Promise<DailyLog | null> {
  const [log, entries] = await Promise.all([getDailyLog(logDate), listEntriesForDate(logDate)]);
  if (entries.length === 0) return log;
  // Never overwrite a log the user approved or edited by hand.
  if (log && (log.status === "approved" || log.editedAt || !isDailyLogStale(log, entries)))
    return log;
  return generateDailyLog(logDate);
}

export async function approveDailyLog(logDate: LogDate): Promise<DailyLog | null> {
  const [log] = await getDb()
    .update(dailyLogs)
    .set({ status: "approved" })
    .where(eq(dailyLogs.logDate, logDate))
    .returning(logColumns);
  return log ?? null;
}

export async function updateDailyLogContent(logDate: LogDate, contentMd: string) {
  const content = dailyLogContentSchema.parse(contentMd);
  const [log] = await getDb()
    .update(dailyLogs)
    .set({ contentMd: content, editedAt: new Date() })
    .where(eq(dailyLogs.logDate, logDate))
    .returning(logColumns);
  return log ?? null;
}
