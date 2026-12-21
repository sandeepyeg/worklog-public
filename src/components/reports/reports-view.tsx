"use client";

import { FileText, Sparkles, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { REPORT_PAGE_SIZE, reportsHref, type ReportFilters } from "@/lib/report-filters";

import { CopyDownload } from "@/components/copy-download";
import { EmptyState } from "@/components/empty-state";
import { MarkdownView } from "@/components/markdown-view";
import { RewriteMenu } from "@/components/rewrite-menu";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { formatLogDate, isLogDate } from "@/lib/dates";
import { generateReportAction, generateReviewAction } from "@/server/actions/reports";
import { rewriteReportAction } from "@/server/actions/rewrite";

type ReportType = "standup" | "weekly" | "monthly" | "review";

export type ReportCardData = {
  id: string;
  type: ReportType;
  title: string;
  generated: string;
  periodStart: string;
  periodEnd: string;
  contentMd: string;
};

export type ReviewRange = { label: string; from: string; to: string };

const TABS: { value: ReportType; label: string; generate?: string; empty: string }[] = [
  {
    value: "standup",
    label: "Standups",
    generate: "Today's standup",
    empty: "A standup is written every workday morning from your previous day.",
  },
  {
    value: "weekly",
    label: "Weekly",
    generate: "This week so far",
    empty: "A manager-ready summary is written at the end of each week.",
  },
  {
    value: "monthly",
    label: "Monthly wins",
    generate: "This month so far",
    empty: "Your biggest wins are collected on the last day of each month.",
  },
  {
    value: "review",
    label: "Reviews",
    empty: "Pick a period above to draft a self-review from your wins and daily logs.",
  },
];

function ReviewForm({
  ranges,
  today,
  onCreated,
}: {
  ranges: ReviewRange[];
  today: string;
  onCreated: (id: string) => void;
}) {
  const ids = { preset: useId(), from: useId(), to: useId() };
  const [preset, setPreset] = useState("0");
  const [from, setFrom] = useState(ranges[0]?.from ?? "");
  const [to, setTo] = useState(ranges[0]?.to ?? "");
  const [pending, startTransition] = useTransition();

  function choose(value: string) {
    setPreset(value);
    const range = ranges[Number(value)];
    if (range) {
      setFrom(range.from);
      setTo(range.to);
    }
  }

  function generate(start: string, end: string) {
    startTransition(async () => {
      try {
        const result = await generateReviewAction(start, end);
        if (result.ok) {
          toast.success("Review draft written");
          onCreated(result.reportId);
        } else toast.error(result.error);
      } catch {
        toast.error("Couldn’t create the review. Try again.");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Draft a performance review</CardTitle>
        <CardDescription>
          Built from your monthly wins, win notes, and daily logs. Edit it before you share it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:grid-cols-2 sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            generate(String(fields.get("from") ?? ""), String(fields.get("to") ?? ""));
          }}
        >
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={ids.preset}>Period</Label>
            <NativeSelect
              id={ids.preset}
              value={preset}
              onChange={(e) => choose(e.target.value)}
              className="w-full"
            >
              {ranges.map((range, i) => (
                <NativeSelectOption key={range.label} value={String(i)}>
                  {range.label}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="custom">Custom dates</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.from}>From</Label>
            <Input
              id={ids.from}
              name="from"
              max={today}
              type="date"
              value={from}
              onInput={(event) => {
                setFrom(event.currentTarget.value);
                setPreset("custom");
              }}
              onChange={(e) => {
                setFrom(e.target.value);
                setPreset("custom");
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.to}>To</Label>
            <Input
              id={ids.to}
              name="to"
              min={from}
              max={today}
              type="date"
              value={to}
              onInput={(event) => {
                setTo(event.currentTarget.value);
                setPreset("custom");
              }}
              onChange={(e) => {
                setTo(e.target.value);
                setPreset("custom");
              }}
            />
          </div>
          <Button
            className="sm:col-span-2 sm:justify-self-end"
            type="submit"
            disabled={pending || !isLogDate(from) || !isLogDate(to) || from > to || to > today}
          >
            <Sparkles aria-hidden className={pending ? "animate-pulse" : undefined} />
            {pending ? "Writing…" : "Write draft"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function ReportsView({
  reports,
  aiConfigured,
  reviewRanges,
  today,
  filters,
  counts,
  total,
  totalPages,
  selectedReport,
}: {
  reports: ReportCardData[];
  filters: ReportFilters;
  counts: Record<ReportType | "all", number>;
  total: number;
  totalPages: number;
  selectedReport: ReportCardData | null;
  aiConfigured: boolean;
  reviewRanges: ReviewRange[];
  today: string;
}) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const filter = filters.type;
  const period = filters.period;
  const navigate = (changes: Partial<ReportFilters>) =>
    startNavigation(() => {
      setSelectedId(null);
      router.push(reportsHref({ ...filters, selected: undefined, ...changes }));
    });
  const [selectedId, setSelectedId] = useState<string | null>(selectedReport?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<ReportType>("weekly");
  const [pending, startTransition] = useTransition();
  const selected =
    reports.find((report) => report.id === selectedId) ??
    (selectedReport?.id === selectedId ? selectedReport : undefined);
  const current = TABS.find((tab) => tab.value === type)!;
  function created(id: string) {
    setCreating(false);
    setSelectedId(id);
    startNavigation(() => router.push(reportsHref({ selected: id })));
  }
  function generate() {
    startTransition(async () => {
      try {
        const result = await generateReportAction(type);
        if (result.ok) {
          toast.success("Report written");
          created(result.reportId);
        } else toast.error(result.error);
      } catch {
        toast.error("Couldn’t create the report. Try again.");
      }
    });
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter report types" className="flex flex-wrap gap-1">
          {[{ value: "all" as const, label: "All" }, ...TABS].map((tab) => (
            <Button
              key={tab.value}
              variant={filter === tab.value ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={filter === tab.value}
              disabled={navigating}
              onClick={() => navigate({ type: tab.value, page: 1 })}
            >
              {tab.label}
              <span className="text-muted-foreground text-xs">{counts[tab.value]}</span>
            </Button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <NativeSelect
            aria-label="Filter report period"
            value={period}
            disabled={navigating}
            onChange={(event) =>
              navigate({ period: event.target.value as ReportFilters["period"], page: 1 })
            }
          >
            <NativeSelectOption value="all">All periods</NativeSelectOption>
            <NativeSelectOption value="month">This month</NativeSelectOption>
            <NativeSelectOption value="last-month">Last month</NativeSelectOption>
            <NativeSelectOption value="year">This year</NativeSelectOption>
          </NativeSelect>
          {aiConfigured ? (
            <Button
              size="sm"
              onClick={() => {
                setType(filter === "all" ? "weekly" : filter);
                setCreating(true);
              }}
            >
              <Plus aria-hidden />
              New report
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        {total
          ? `${(filters.page - 1) * REPORT_PAGE_SIZE + 1}–${Math.min(filters.page * REPORT_PAGE_SIZE, total)} of ${total}`
          : "0"}{" "}
        {total === 1 ? "report" : "reports"} · Open one to read, copy, download, or rewrite.
      </p>
      {reports.length ? (
        <ul
          className="bg-card divide-y rounded-xl border"
          aria-label="Saved reports"
          aria-busy={navigating}
        >
          {reports.map((report) => (
            <li key={report.id}>
              <button
                className="hover:bg-muted/50 focus-visible:ring-ring flex w-full items-center gap-4 px-4 py-4 text-left outline-none focus-visible:ring-2 sm:px-5"
                onClick={() => setSelectedId(report.id)}
              >
                <span className="bg-muted hidden size-10 shrink-0 items-center justify-center rounded-lg sm:flex">
                  <FileText aria-hidden className="text-muted-foreground size-5" />
                </span>
                <span className="min-w-0 flex-1 space-y-1.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{report.title}</span>
                    <Badge variant="outline">
                      {TABS.find((tab) => tab.value === report.type)?.label}
                    </Badge>
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-sm">
                    {report.contentMd
                      .replace(/^#{1,6} /gm, "")
                      .replace(/\*\*/g, "")
                      .replace(/\n/g, " ")}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {formatLogDate(report.periodStart, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                    {report.periodStart !== report.periodEnd
                      ? ` – ${formatLogDate(report.periodEnd, { month: "short", day: "numeric", year: "numeric" })}`
                      : ""}
                  </span>
                </span>
                <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={FileText}
          title={counts.all ? "No reports match these filters" : "Your reports will appear here"}
          description={
            counts.all
              ? "Choose another type or period."
              : "Standups, weekly summaries, and monthly wins are saved here automatically. You can also create a report when you need one."
          }
        />
      )}
      {totalPages > 1 ? (
        <nav
          aria-label="Report pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
            Page {filters.page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={navigating || filters.page <= 1}
              onClick={() => navigate({ page: filters.page - 1 })}
            >
              <ChevronLeft aria-hidden />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={navigating || filters.page >= totalPages}
              onClick={() => navigate({ page: filters.page + 1 })}
            >
              Next
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </nav>
      ) : null}
      <Dialog
        open={selectedId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{selected?.title ?? "Opening report…"}</DialogTitle>
            <DialogDescription>
              {selected ? `Written ${selected.generated}` : "Loading the report you just created."}
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b pb-4">
                <CopyDownload
                  markdown={selected.contentMd}
                  filename={`worklog-${selected.type}-${selected.periodStart}.md`}
                />
                {aiConfigured ? (
                  <RewriteMenu onRewrite={(preset) => rewriteReportAction(selected.id, preset)} />
                ) : null}
              </div>
              <MarkdownView markdown={selected.contentMd} />
            </>
          ) : (
            <div role="status" className="text-muted-foreground py-6 text-sm">
              Loading report…
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={creating}
        onOpenChange={(open) => {
          if (!pending) setCreating(open);
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create a report</DialogTitle>
            <DialogDescription>
              Turn your saved work into something ready to read or share.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="new-report-type">Report type</Label>
            <NativeSelect
              id="new-report-type"
              className="w-full"
              value={type}
              disabled={pending}
              onChange={(event) => setType(event.target.value as ReportType)}
            >
              {TABS.map((tab) => (
                <NativeSelectOption key={tab.value} value={tab.value}>
                  {tab.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {type === "review" ? (
            <ReviewForm ranges={reviewRanges} today={today} onCreated={created} />
          ) : (
            <div className="space-y-4 rounded-xl border p-4">
              <p className="text-sm font-medium">{current.generate}</p>
              <p className="text-muted-foreground text-sm">{current.empty}</p>
              <Button onClick={generate} disabled={pending}>
                <Sparkles aria-hidden />
                {pending ? "Writing…" : "Generate report"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
