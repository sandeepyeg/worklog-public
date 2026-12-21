import "server-only";

import { and, arrayContains, asc, desc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { actionItems, entries } from "@/db/schema";
import { isLogDate, toLogDate, type LogDate } from "@/lib/dates";
import { parseDueDate } from "@/lib/due-dates";
import { extractHashtags, parseTaggedText } from "@/lib/tags";
import { getSettings } from "@/server/services/settings";

// Raw entries hold exactly what the user wrote (minus the tag prefix, which
// becomes `kind`). Only the user edits them; AI output lives elsewhere.

export const entryTextSchema = z
  .string()
  .trim()
  .min(1, "Note is empty")
  .max(8000, "Note is too long");

const entryColumns = {
  id: entries.id,
  createdAt: entries.createdAt,
  logDate: entries.logDate,
  source: entries.source,
  sourceClient: entries.sourceClient,
  sourceUrl: entries.sourceUrl,
  kind: entries.kind,
  rawText: entries.rawText,
  polishedText: entries.polishedText,
  editedAt: entries.editedAt,
  telegramMessageId: entries.telegramMessageId,
  tags: entries.tags,
};

export type Entry = {
  id: string;
  createdAt: Date;
  logDate: LogDate;
  source: (typeof entries.$inferSelect)["source"];
  kind: (typeof entries.$inferSelect)["kind"];
  sourceClient?: string | null;
  sourceUrl?: string | null;
  rawText: string;
  polishedText?: string | null;
  editedAt: Date | null;
  telegramMessageId: number | null;
  tags: string[];
};

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

const ACTION_ITEM_MAX = 1000;

/**
 * Keep a todo entry's open action item in step with the entry: updated in place
 * (so nudge count and snoozes survive edits), removed if it's no longer a todo.
 * Items already done or dropped are left alone.
 */
async function syncActionItem(
  tx: Tx,
  entry: Pick<Entry, "id" | "kind" | "rawText" | "polishedText" | "createdAt" | "logDate">,
) {
  const open = and(
    eq(actionItems.sourceEntryId, entry.id),
    isNull(actionItems.doneAt),
    isNull(actionItems.droppedAt),
  );
  if (entry.kind !== "todo") {
    await tx.delete(actionItems).where(open);
    return;
  }

  const values = {
    text: parseTaggedText(entry.polishedText ?? entry.rawText).text.slice(0, ACTION_ITEM_MAX),
    dueDate: parseDueDate(entry.polishedText ?? entry.rawText, entry.logDate),
  };
  const updated = await tx
    .update(actionItems)
    .set(values)
    .where(open)
    .returning({ id: actionItems.id });
  if (updated.length) return;

  const [closed] = await tx
    .select({ id: actionItems.id })
    .from(actionItems)
    .where(eq(actionItems.sourceEntryId, entry.id))
    .limit(1);
  if (closed) return;

  // Dated like the note, so it isn't nudged about the moment it's created.
  await tx
    .insert(actionItems)
    .values({ ...values, sourceEntryId: entry.id, createdAt: entry.createdAt });
}

export async function createEntry(input: {
  text: string;
  /** MCP supplies an explicit kind and must preserve the submitted wording. */
  parsePrefix?: boolean;
  /** Stable ID for retrying a web capture without duplicating it. */
  id?: string;
  polishedText?: string;
  kind?: Entry["kind"];
  source: Entry["source"];
  sourceClient?: string;
  sourceUrl?: string;
  mcpPayloadHash?: string;
  at?: Date;
  /** File the note under this day instead of the day `at` falls on (catching up on a past day). */
  logDate?: LogDate;
  telegramMessageId?: number;
}): Promise<Entry> {
  const validatedText = entryTextSchema.parse(input.text);
  const parsed =
    input.parsePrefix === false
      ? { kind: "note" as const, text: validatedText }
      : parseTaggedText(validatedText);
  const text = parsed.text;
  const kind =
    parsed.kind !== "note"
      ? parsed.kind
      : input.kind === undefined
        ? "note"
        : z.enum(["note", "meeting", "todo", "win"]).parse(input.kind);
  const polishedText =
    input.polishedText === undefined ? null : entryTextSchema.parse(input.polishedText);
  const id = input.id === undefined ? undefined : z.uuid().parse(input.id);
  const at = input.at ?? new Date();
  const { timezone } = await getSettings();

  return getDb().transaction(async (tx) => {
    let [entry] = await tx
      .insert(entries)
      .values({
        id,
        polishedText,
        createdAt: at,
        logDate: input.logDate ?? toLogDate(at, timezone),
        source: input.source,
        sourceClient: input.sourceClient,
        sourceUrl: input.sourceUrl,
        mcpPayloadHash: input.mcpPayloadHash,
        kind,
        rawText: text,
        tags: extractHashtags(`${text} ${polishedText ?? ""}`),
        telegramMessageId: input.telegramMessageId,
      })
      .onConflictDoNothing({ target: entries.id })
      .returning(entryColumns);
    if (!entry && id) {
      [entry] = await tx.select(entryColumns).from(entries).where(eq(entries.id, id));
      return entry;
    }
    if (kind === "todo") await syncActionItem(tx, entry);
    return entry;
  });
}

export async function listEntriesForDate(logDate: LogDate): Promise<Entry[]> {
  return getDb()
    .select(entryColumns)
    .from(entries)
    .where(eq(entries.logDate, logDate))
    .orderBy(asc(entries.createdAt));
}

export async function listEntriesBetween(from: LogDate, to: LogDate): Promise<Entry[]> {
  return getDb()
    .select(entryColumns)
    .from(entries)
    .where(and(gte(entries.logDate, from), lte(entries.logDate, to)))
    .orderBy(asc(entries.createdAt));
}

/** The most recent day before `date` (and on/after `since`) that has any notes. */
export async function findLatestLogDateBefore(
  date: LogDate,
  since: LogDate,
): Promise<LogDate | null> {
  const [row] = await getDb()
    .select({ logDate: entries.logDate })
    .from(entries)
    .where(and(lt(entries.logDate, date), gte(entries.logDate, since)))
    .orderBy(desc(entries.logDate))
    .limit(1);
  return row?.logDate ?? null;
}

/** Days in a range that have notes, with counts (for the History calendar). Optionally one project. */
export async function countEntriesByDay(from: LogDate, to: LogDate, project?: string) {
  const rows = await getDb()
    .select({ logDate: entries.logDate, count: sql<number>`count(*)::int` })
    .from(entries)
    .where(
      and(
        gte(entries.logDate, from),
        lte(entries.logDate, to),
        project ? arrayContains(entries.tags, [project]) : undefined,
      ),
    )
    .groupBy(entries.logDate);
  return new Map(rows.map((r) => [r.logDate, r.count]));
}

export type Project = { tag: string; count: number; lastDate: LogDate };

/** Every #project used in notes, most recently used first. */
export async function listProjects(): Promise<Project[]> {
  const rows = await getDb().execute<{ tag: string; count: number; last_date: string }>(sql`
    select tag, count(*)::int as count, max(log_date)::text as last_date
    from entries, unnest(tags) as tag
    group by tag
    order by max(log_date) desc, count(*) desc
  `);
  return rows.map((r) => ({ tag: r.tag, count: r.count, lastDate: r.last_date }));
}

export async function getEntry(id: string): Promise<Entry | null> {
  const [entry] = await getDb().select(entryColumns).from(entries).where(eq(entries.id, id));
  return entry ?? null;
}

export async function getLatestEntry(): Promise<Entry | null> {
  const [entry] = await getDb()
    .select(entryColumns)
    .from(entries)
    .orderBy(desc(entries.createdAt))
    .limit(1);
  return entry ?? null;
}

export async function getEntryByTelegramMessageId(messageId: number): Promise<Entry | null> {
  const [entry] = await getDb()
    .select(entryColumns)
    .from(entries)
    .where(eq(entries.telegramMessageId, messageId));
  return entry ?? null;
}

/** Replace an entry's text (tags are re-read, so the kind can change). */
export async function updateEntryText(
  id: string,
  newText: string,
  explicitKind?: Entry["kind"],
): Promise<Entry | null> {
  const validated = entryTextSchema.parse(newText);
  const { kind, text } =
    explicitKind === undefined
      ? parseTaggedText(validated)
      : { kind: z.enum(["note", "meeting", "todo", "win"]).parse(explicitKind), text: validated };

  return getDb().transaction(async (tx) => {
    const [entry] = await tx
      .update(entries)
      .set({
        rawText: text,
        polishedText: null,
        kind,
        tags: extractHashtags(text),
        editedAt: new Date(),
      })
      .where(eq(entries.id, id))
      .returning(entryColumns);
    if (!entry) return null;
    await syncActionItem(tx, entry);
    return entry;
  });
}

/** Partial edits from an explicitly requested MCP operation. Metadata edits keep approved text. */
export async function updateEntryDetails(id: string, raw: unknown): Promise<Entry | null> {
  const patch = z
    .strictObject({
      text: entryTextSchema.optional(),
      polishedText: entryTextSchema.nullable().optional(),
      kind: z.enum(["note", "meeting", "todo", "win"]).optional(),
      logDate: z.string().refine(isLogDate).optional(),
    })
    .refine((value) => Object.values(value).some((v) => v !== undefined))
    .parse(raw);
  return getDb().transaction(async (tx) => {
    const [old] = await tx
      .select(entryColumns)
      .from(entries)
      .where(eq(entries.id, z.uuid().parse(id)))
      .for("update");
    if (!old) return null;
    const [task] = await tx
      .select({ id: actionItems.id, dueDate: actionItems.dueDate })
      .from(actionItems)
      .where(
        and(
          eq(actionItems.sourceEntryId, old.id),
          isNull(actionItems.doneAt),
          isNull(actionItems.droppedAt),
        ),
      )
      .limit(1);
    const text = patch.text ?? old.rawText;
    const polishedText =
      patch.polishedText !== undefined
        ? patch.polishedText
        : patch.text !== undefined
          ? null
          : old.polishedText;
    const [entry] = await tx
      .update(entries)
      .set({
        rawText: text,
        polishedText,
        kind: patch.kind ?? old.kind,
        logDate: patch.logDate ?? old.logDate,
        tags: extractHashtags(`${text} ${polishedText ?? ""}`),
        editedAt: new Date(),
      })
      .where(eq(entries.id, old.id))
      .returning(entryColumns);
    await syncActionItem(tx, entry);
    // Refiling a task or changing metadata must not silently move its deadline.
    if (
      task &&
      entry.kind === "todo" &&
      patch.text === undefined &&
      patch.polishedText === undefined
    )
      await tx
        .update(actionItems)
        .set({ dueDate: task.dueDate })
        .where(eq(actionItems.id, task.id));
    return entry;
  });
}

/** Delete an entry and any open action item it created. Returns the deleted entry. */
export async function deleteEntry(id: string): Promise<Entry | null> {
  return getDb().transaction(async (tx) => {
    await tx
      .delete(actionItems)
      .where(and(eq(actionItems.sourceEntryId, id), isNull(actionItems.doneAt)));
    const [entry] = await tx.delete(entries).where(eq(entries.id, id)).returning(entryColumns);
    return entry ?? null;
  });
}
