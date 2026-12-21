"use client";

import { useRouter } from "next/navigation";

import { Calendar } from "@/components/ui/calendar";

// Calendar dates are plain "YYYY-MM-DD" days; build local-midnight Dates so the
// grid shows the same day everywhere, whatever the browser's time zone.
function toDate(logDate: string) {
  const [y, m, d] = logDate.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toLogDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function MonthCalendar({
  month,
  today,
  loggedDays,
  project,
}: {
  /** First day of the month shown, YYYY-MM-01. */
  month: string;
  today: string;
  loggedDays: string[];
  /** Keep the project filter when changing months. */
  project?: string;
}) {
  const router = useRouter();

  return (
    <Calendar
      mode="single"
      month={toDate(month)}
      today={toDate(today)}
      endMonth={toDate(today)}
      disabled={{ after: toDate(today) }}
      onMonthChange={(next) =>
        router.push(
          `/history?month=${toLogDate(next).slice(0, 7)}${project ? `&project=${encodeURIComponent(project)}` : ""}`,
        )
      }
      onDayClick={(day, modifiers) => {
        if (!modifiers.disabled) router.push(`/history/${toLogDate(day)}`);
      }}
      modifiers={{ logged: loggedDays.map(toDate) }}
      modifiersClassNames={{
        logged:
          "[&_button]:font-semibold [&_button]:after:absolute [&_button]:after:bottom-1 [&_button]:after:left-1/2 [&_button]:after:size-1 [&_button]:after:-translate-x-1/2 [&_button]:after:rounded-full [&_button]:after:bg-primary",
      }}
      className="rounded-xl border p-3 [--cell-size:--spacing(10)]"
    />
  );
}
