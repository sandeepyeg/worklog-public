import type { OpenActionItem } from "@/components/action-items/open-action-items";
import { DayWorkspace } from "@/components/day/day-workspace";
import { formatLogDate, toLogDate, todayLogDate, type LogDate } from "@/lib/dates";
import { listActionItemsForDate } from "@/server/services/action-items";
import { isAiConfigured } from "@/server/ai/gemini";
import { getDailyLog, isDailyLogStale } from "@/server/services/daily-logs";
import { listEntriesForDate } from "@/server/services/entries";

/** Notes and the daily log for one day. Used for today and selected past days. Call requireUser() first. */
export async function DayView({
  logDate,
  isToday,
  timeZone,
  actionItems,
}: {
  logDate: LogDate;
  isToday: boolean;
  timeZone: string;
  actionItems?: OpenActionItem[];
}) {
  const [entries, log, dayTasks] = await Promise.all([
    listEntriesForDate(logDate),
    getDailyLog(logDate),
    listActionItemsForDate(logDate),
  ]);
  const today = todayLogDate(timeZone);
  const now = new Date();
  const dayItems: OpenActionItem[] = dayTasks.map((item) => ({
    id: item.id,
    sourceEntryId: item.sourceEntryId,
    createdAt: item.createdAt,
    text: item.text,
    from: formatLogDate(logDate, { month: "short", day: "numeric" }),
    closed: item.doneAt ? "done" : item.droppedAt ? "dropped" : undefined,
    overdue: !!item.dueDate && item.dueDate < today,
    due: item.dueDate
      ? `Due ${formatLogDate(item.dueDate, { month: "short", day: "numeric" })}`
      : null,
    snoozed:
      item.remindAt && item.remindAt > now
        ? `Next reminder ${formatLogDate(toLogDate(item.remindAt, timeZone), { month: "short", day: "numeric" })}`
        : null,
  }));
  const allItems = [
    ...dayItems,
    ...(actionItems ?? []).filter((item) => !dayItems.some((dayItem) => dayItem.id === item.id)),
  ];

  return (
    <DayWorkspace
      key={logDate}
      logDate={logDate}
      isToday={isToday}
      timeZone={timeZone}
      entries={entries.map(
        ({
          id,
          createdAt,
          source,
          sourceClient,
          sourceUrl,
          kind,
          rawText,
          polishedText,
          editedAt,
        }) => ({
          id,
          createdAt,
          source,
          sourceClient,
          sourceUrl,
          kind,
          rawText,
          polishedText,
          editedAt,
        }),
      )}
      logGeneratedAt={log?.generatedAt}
      aiConfigured={isAiConfigured()}
      actionItems={allItems}
      log={
        log
          ? {
              contentMd: log.contentMd,
              status: log.status,
              edited: log.editedAt !== null,
              stale: isDailyLogStale(log, entries),
            }
          : null
      }
    />
  );
}
