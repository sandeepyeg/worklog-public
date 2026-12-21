import { notFound, redirect } from "next/navigation";
import { isLogDate, todayLogDate } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { getSettings } from "@/server/services/settings";

export default async function HistoryDayPage({ params }: PageProps<"/history/[date]">) {
  await requireUser();
  const { date } = await params;
  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  if (!isLogDate(date) || date > today) notFound();
  redirect(date === today ? "/today" : `/today?date=${date}`);
}
