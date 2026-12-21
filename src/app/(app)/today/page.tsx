import type { Metadata } from "next";
import { z } from "zod";

import { DayView } from "@/components/day/day-view";
import { formatLogDate, isLogDate, todayLogDate, toLogDate } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { listOpenActionItems } from "@/server/services/action-items";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "Worklog" };

export default async function TodayPage({ searchParams }: PageProps<"/today">) {
  await requireUser();
  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  const query = await searchParams;
  const parsed = z.string().refine(isLogDate).safeParse(query.date);
  const date = parsed.success && parsed.data <= today ? parsed.data : today;
  const openItems = date === today ? await listOpenActionItems() : [];
  const now = new Date();

  return (
    <>
      <DayView
        logDate={date}
        isToday={date === today}
        timeZone={timezone}
        actionItems={openItems.map((item) => ({
          id: item.id,
          sourceEntryId: item.sourceEntryId,
          createdAt: item.createdAt,
          text: item.text,
          from: formatLogDate(item.sourceLogDate ?? toLogDate(item.createdAt, timezone), {
            month: "short",
            day: "numeric",
          }),
          overdue: item.dueDate !== null && item.dueDate < today,
          snoozed:
            item.remindAt && item.remindAt > now
              ? `Next reminder ${formatLogDate(toLogDate(item.remindAt, timezone), { weekday: "short", month: "short", day: "numeric" })}`
              : null,
          due: !item.dueDate
            ? null
            : item.dueDate === today
              ? "Due today"
              : item.dueDate < today
                ? `Overdue since ${formatLogDate(item.dueDate, { weekday: "short", month: "short", day: "numeric" })}`
                : `Due ${formatLogDate(item.dueDate, { weekday: "short", month: "short", day: "numeric" })}`,
        }))}
      />
    </>
  );
}
