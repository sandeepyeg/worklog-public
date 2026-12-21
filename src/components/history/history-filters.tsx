"use client";

import { CalendarDays, Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger, PopoverTitle } from "@/components/ui/popover";
import { formatLogDate, isLogDate } from "@/lib/dates";

function localDate(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function dateString(value?: Date) {
  if (!value) return "";
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function HistoryFilters({
  from,
  to,
  today,
  range,
  project,
  projects,
}: {
  from: string;
  to: string;
  today: string;
  range: string;
  project: string;
  projects: { tag: string; count: number }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const [pending, startTransition] = useTransition();
  const valid = isLogDate(start) && isLogDate(end) && start <= end && end <= today;
  function href(nextRange: string, nextProject = project) {
    const params = new URLSearchParams({ range: nextRange });
    if (nextRange === "custom") {
      params.set("from", from);
      params.set("to", to);
    }
    if (nextProject) params.set("project", nextProject);
    return `/history?${params}`;
  }
  function apply(startValue: string, endValue: string) {
    if (!isLogDate(startValue) || !isLogDate(endValue) || startValue > endValue || endValue > today)
      return;
    const params = new URLSearchParams({ range: "custom", from: startValue, to: endValue });
    if (project) params.set("project", project);
    setOpen(false);
    startTransition(() => router.push(`/history?${params}`));
  }
  function selectDates(value?: DateRange) {
    setStart(dateString(value?.from));
    setEnd(dateString(value?.to));
  }
  return (
    <div
      className="bg-card space-y-3 rounded-xl border p-3 sm:p-4"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Quick date filters" className="flex flex-wrap gap-1">
          {[
            ["month", "This month"],
            ["lastmonth", "Last month"],
            ["week", "Last 7 days"],
          ].map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={range === value ? "secondary" : "ghost"}
              nativeButton={false}
              render={
                <Link href={href(value)} aria-current={range === value ? "page" : undefined} />
              }
            >
              {label}
            </Button>
          ))}
        </nav>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button variant="outline" aria-label="Choose date range" />}>
            <CalendarDays aria-hidden />
            {formatLogDate(from, { month: "short", day: "numeric" })} –{" "}
            {formatLogDate(to, { month: "short", day: "numeric", year: "numeric" })}
            <ChevronDown aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3">
            <PopoverTitle>Choose a date range</PopoverTitle>
            <Calendar
              captionLayout="dropdown"
              mode="range"
              defaultMonth={localDate(to)}
              today={localDate(today)}
              endMonth={localDate(today)}
              disabled={{ after: localDate(today) }}
              selected={
                isLogDate(start)
                  ? { from: localDate(start), to: isLogDate(end) ? localDate(end) : undefined }
                  : undefined
              }
              onSelect={selectDates}
              className="w-full p-0 [--cell-size:--spacing(9)]"
            />
            <form
              className="space-y-3 border-t pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                apply(String(data.get("from") ?? ""), String(data.get("to") ?? ""));
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="history-from">From</Label>
                  <Input
                    id="history-from"
                    name="from"
                    type="date"
                    value={start}
                    max={today}
                    onChange={(event) => setStart(event.target.value)}
                    onInput={(event) => setStart(event.currentTarget.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="history-to">To</Label>
                  <Input
                    id="history-to"
                    name="to"
                    type="date"
                    value={end}
                    min={start}
                    max={today}
                    onChange={(event) => setEnd(event.target.value)}
                    onInput={(event) => setEnd(event.currentTarget.value)}
                  />
                </div>
              </div>
              <Button className="w-full" type="submit" disabled={!valid || pending}>
                <Check aria-hidden />
                Apply dates
              </Button>
            </form>
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <Label htmlFor="history-project" className="text-muted-foreground text-xs">
          Project
        </Label>
        <NativeSelect
          id="history-project"
          value={project}
          onChange={(event) => startTransition(() => router.push(href(range, event.target.value)))}
          disabled={pending}
          className="max-w-64"
        >
          <NativeSelectOption value="">All projects</NativeSelectOption>
          {project && !projects.some((item) => item.tag === project) ? (
            <NativeSelectOption value={project}>#{project}</NativeSelectOption>
          ) : null}
          {projects.map((item) => (
            <NativeSelectOption key={item.tag} value={item.tag}>
              #{item.tag} ({item.count})
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {project || range !== "month" ? (
          <Button size="sm" variant="ghost" nativeButton={false} render={<Link href="/history" />}>
            Reset filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
