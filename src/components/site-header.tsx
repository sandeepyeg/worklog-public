"use client";

import { Suspense } from "react";
import { WorkspaceDatePicker } from "@/components/day/workspace-date-picker";
import { usePathname } from "next/navigation";
import { CommandButton } from "@/components/command-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { formatLogDate, isLogDate } from "@/lib/dates";

const PAGES: Record<string, { title: string; description: string }> = {
  "/history": {
    title: "History",
    description: "Find an older day, then open it to read or edit your work.",
  },
  "/settings": {
    title: "Settings",
    description: "Schedule, writing style, days off, and privacy.",
  },
  "/ask": { title: "Ask", description: "Search and ask questions about your past work." },
  "/reports": {
    title: "Reports",
    description: "Standups, weekly summaries, and monthly wins. Copy or download any of them.",
  },
};
export function SiteHeader({ today, dateLabel }: { today: string; dateLabel: string }) {
  const pathname = usePathname();
  const historyDate = pathname.startsWith("/history/") ? pathname.slice("/history/".length) : "";
  const page =
    pathname === "/today"
      ? { title: "Worklog", description: dateLabel }
      : isLogDate(historyDate)
        ? { title: formatLogDate(historyDate), description: historyDate.slice(0, 4) }
        : PAGES[pathname];
  return (
    <header className="bg-background/80 supports-backdrop-filter:bg-background/60 sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      {page ? (
        <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <h1 className="hidden truncate text-sm font-semibold sm:block sm:shrink-0">
            {page.title}
          </h1>
          {pathname !== "/today" ? (
            <p
              className="text-muted-foreground truncate text-xs sm:text-sm"
              title={page.description}
            >
              {page.description}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {pathname === "/today" ? (
          <Suspense fallback={<span className="text-muted-foreground text-xs">{dateLabel}</span>}>
            <WorkspaceDatePicker today={today} />
          </Suspense>
        ) : (
          <CommandButton />
        )}
        {pathname === "/today" ? (
          <div className="hidden lg:block">
            <CommandButton />
          </div>
        ) : null}
        <ThemeToggle />
      </div>
    </header>
  );
}
