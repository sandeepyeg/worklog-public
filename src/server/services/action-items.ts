import "server-only";

import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { actionItems, entries } from "@/db/schema";
import type { LogDate } from "@/lib/dates";

export type ActionItem = {
  id: string;
  sourceEntryId?: string | null;
  sourceLogDate?: LogDate | null;
  doneAt?: Date | null;
  droppedAt?: Date | null;
  text: string;
  createdAt: Date;
  dueDate: LogDate | null;
  remindAt: Date | null;
  nudgeCount: number;
};

const columns = {
  id: actionItems.id,
  sourceEntryId: actionItems.sourceEntryId,
  doneAt: actionItems.doneAt,
  droppedAt: actionItems.droppedAt,
  text: actionItems.text,
  createdAt: actionItems.createdAt,
  dueDate: actionItems.dueDate,
  remindAt: actionItems.remindAt,
  nudgeCount: actionItems.nudgeCount,
};

const HOUR = 60 * 60 * 1000;
/** Undated items: wait this long after a nudge before nudging again. */
export const RENUDGE_AFTER_MS = 48 * HOUR;
/** Due or overdue items: nudge again the next morning. */
const OVERDUE_RENUDGE_MS = 20 * HOUR;
/** A new undated item is first nudged once it's at least this old. */
const FIRST_NUDGE_AFTER_MS = 12 * HOUR;
/** After this many nudges, ask whether the item is still relevant. */
export const STILL_RELEVANT_AFTER = 3;
export const SNOOZE_MS = 7 * 24 * HOUR;

const isOpen = and(isNull(actionItems.doneAt), isNull(actionItems.droppedAt));

export async function listOpenActionItems(): Promise<ActionItem[]> {
  return getDb()
    .select({ ...columns, sourceLogDate: entries.logDate })
    .from(actionItems)
    .leftJoin(entries, eq(entries.id, actionItems.sourceEntryId))
    .where(isOpen)
    .orderBy(sql`${actionItems.dueDate} asc nulls last`, asc(actionItems.createdAt));
}

/** Include completed tasks on their source day so marking done doesn't make them reappear as open notes. */
export async function listActionItemsForDate(logDate: LogDate): Promise<ActionItem[]> {
  return getDb()
    .select(columns)
    .from(actionItems)
    .innerJoin(entries, eq(entries.id, actionItems.sourceEntryId))
    .where(eq(entries.logDate, logDate));
}

/**
 * Open items to nudge about now (and not snoozed):
 * - with a due date: from the morning it's due, then daily while overdue;
 * - without one: once it's a few hours old, then every couple of days.
 */
export async function listActionItemsToNudge(now: Date, today: LogDate): Promise<ActionItem[]> {
  return getDb()
    .select(columns)
    .from(actionItems)
    .where(
      and(
        isOpen,
        or(isNull(actionItems.remindAt), lte(actionItems.remindAt, now)),
        or(
          and(isNotNull(actionItems.dueDate), lte(actionItems.dueDate, today)),
          and(
            isNull(actionItems.dueDate),
            lt(actionItems.createdAt, new Date(now.getTime() - FIRST_NUDGE_AFTER_MS)),
          ),
        ),
      ),
    )
    .orderBy(sql`${actionItems.dueDate} asc nulls last`, asc(actionItems.createdAt));
}

/** Count a nudge and schedule the next one. */
export async function recordNudges(items: ActionItem[], now: Date) {
  const db = getDb();
  for (const item of items) {
    const wait = item.dueDate ? OVERDUE_RENUDGE_MS : RENUDGE_AFTER_MS;
    await db
      .update(actionItems)
      .set({
        nudgeCount: sql`${actionItems.nudgeCount} + 1`,
        remindAt: new Date(now.getTime() + wait),
      })
      .where(eq(actionItems.id, item.id));
  }
}

async function closeOpen(id: string, values: Partial<typeof actionItems.$inferInsert>) {
  const [item] = await getDb()
    .update(actionItems)
    .set(values)
    .where(and(eq(actionItems.id, id), isOpen))
    .returning(columns);
  return item ?? null;
}

/** Mark done. Returns the item, or null if it doesn't exist or isn't open. */
export function markActionItemDone(id: string) {
  return closeOpen(id, { doneAt: new Date() });
}

/** No longer relevant: hide it without counting it as done. */
export function dropActionItem(id: string) {
  return closeOpen(id, { droppedAt: new Date() });
}

/** Don't nudge about it for a week. */
export function snoozeActionItem(id: string, now = new Date()) {
  return closeOpen(id, { remindAt: new Date(now.getTime() + SNOOZE_MS) });
}

export async function snoozeActionItems(ids: string[], until: Date) {
  if (!ids.length) return;
  await getDb().update(actionItems).set({ remindAt: until }).where(inArray(actionItems.id, ids));
}
