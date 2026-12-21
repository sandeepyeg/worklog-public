"use client";

import {
  Check,
  Save,
  Undo2,
  LoaderCircle,
  type LucideIcon,
  ChevronRight,
  ListFilter,
  MessageSquareText,
  NotebookPen,
  Sparkles,
} from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { OpenActionItems, type OpenActionItem } from "@/components/action-items/open-action-items";
import { AskResults } from "@/components/ask/ask-panel";
import { DailyLogCard, type DailyLogView } from "@/components/daily-log/daily-log-card";
import { EntryItem, type TimelineEntry } from "@/components/entries/entry-item";
import { EmptyState } from "@/components/empty-state";
import { MarkdownView } from "@/components/markdown-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Textarea } from "@/components/ui/textarea";
import { formatTime } from "@/lib/dates";
import { useFocusTarget } from "@/lib/focus-intent";
import { askAction } from "@/server/actions/ask";
import type { AskResult } from "@/server/services/search";
import { previewCaptureAction, saveCaptureAction } from "@/server/actions/capture";
import { completeActionItemAction } from "@/server/actions/action-items";

const FILTERS = [
  ["all", "All"],
  ["note", "Notes"],
  ["meeting", "Meetings"],
  ["win", "Wins"],
  ["todo", "To-dos"],
  ["log", "Daily logs"],
] as const;
type Filter = (typeof FILTERS)[number][0];
type FeedItem = {
  id: string;
  type: Exclude<Filter, "all">;
  text: string;
  at: Date;
  entry?: TimelineEntry;
  task?: OpenActionItem;
};

function CaptureAction({
  label,
  detail,
  icon: Icon,
  onClick,
  disabled,
  busy = false,
}: {
  label: string;
  detail: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled: boolean;
  busy?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
        >
          {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <Icon aria-hidden />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}

export function DayWorkspace({
  logDate,
  timeZone,
  entries,
  log,
  logGeneratedAt,
  aiConfigured,
  actionItems = [],
}: {
  logDate: string;
  isToday: boolean;
  timeZone: string;
  entries: TimelineEntry[];
  log: DailyLogView | null;
  logGeneratedAt?: Date;
  aiConfigured: boolean;
  actionItems?: OpenActionItem[];
}) {
  const [askOpen, setAskOpen] = useState(false);
  const [asked, setAsked] = useState("");
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [asking, startAsk] = useTransition();
  const inputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useFocusTarget("new-note", textareaRef);
  const captureId = useRef<string | null>(null);
  const [text, setText] = useState("");
  const [previewKind, setPreviewKind] = useState<TimelineEntry["kind"]>("note");
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [taskPending, startTask] = useTransition();
  const [operation, setOperation] = useState<"polish" | "save" | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  function ask() {
    const question = (preview ?? text).trim();
    if (question.length < 2 || asking || pending) return;
    if (question.length > 500) {
      toast.error("Keep your question under 500 characters.");
      return;
    }
    setAsked(question);
    setAskResult(null);
    setAskError(null);
    setAskOpen(true);
    startAsk(async () => {
      try {
        const response = await askAction(question);
        if (response.ok) setAskResult(response);
        else setAskError(response.error);
      } catch {
        setAskError("Couldn’t search your log. Try again.");
      }
    });
  }

  function polish() {
    if (!text.trim() || pending) return;
    setOperation("polish");
    startTransition(async () => {
      try {
        const result = await previewCaptureAction(text);
        if (result.ok) {
          setPreview(result.content);
          setPreviewKind(result.kind);
        } else toast.error(result.error);
      } catch {
        toast.error("Couldn’t polish this. Your text is still here—try again.");
      } finally {
        setOperation(null);
      }
    });
  }

  function save() {
    if (pending || !(preview ?? text).trim()) return;
    captureId.current ??= crypto.randomUUID();
    setOperation("save");
    startTransition(async () => {
      try {
        const result = await saveCaptureAction({
          id: captureId.current!,
          text,
          polishedText: preview ?? undefined,
          kind: preview === null ? undefined : previewKind,
          logDate,
        });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setText("");
        setPreview(null);
        captureId.current = null;
        setFilter("all");
        toast.success("Saved to your log");
        textareaRef.current?.focus();
      } catch {
        toast.error("Couldn’t save. Your text is still here—try again.");
      } finally {
        setOperation(null);
      }
    });
  }

  const taskSources = new Set(actionItems.map((item) => item.sourceEntryId));
  const feed: FeedItem[] = [
    ...entries
      .filter((entry) => !taskSources.has(entry.id))
      .map((entry) => ({
        id: entry.id,
        type: entry.kind,
        text: entry.polishedText ?? entry.rawText,
        at: entry.createdAt,
        entry,
      })),
    ...actionItems.map((task): FeedItem => ({
      id: task.id,
      type: "todo",
      text:
        entries.find((entry) => entry.id === task.sourceEntryId)?.polishedText ??
        entries.find((entry) => entry.id === task.sourceEntryId)?.rawText ??
        task.text,
      at: task.createdAt ?? new Date(`${logDate}T12:00:00Z`),
      task,
      entry: entries.find((entry) => entry.id === task.sourceEntryId),
    })),
    ...(log
      ? [
          {
            id: "daily-log",
            type: "log" as const,
            text: log.contentMd,
            at: logGeneratedAt ?? new Date(`${logDate}T12:00:00Z`),
          },
        ]
      : []),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const visible = filter === "all" ? feed : feed.filter((item) => item.type === filter);
  const selected = feed.find((item) => item.id === selectedId);

  return (
    <div className="space-y-6">
      <section
        aria-label="Quick capture"
        aria-busy={pending || undefined}
        className="bg-background/95 sticky top-16 z-20 rounded-2xl border p-4 shadow-sm backdrop-blur sm:p-5"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <Label htmlFor={inputId} className="flex items-center gap-2 text-base font-medium">
            {preview === null ? (
              <NotebookPen className="size-4" aria-hidden />
            ) : (
              <Sparkles className="size-4" aria-hidden />
            )}
            {preview === null ? "What’s on your mind?" : "How does this look?"}
          </Label>
          {preview !== null ? (
            <Badge variant="secondary">
              AI preview · {FILTERS.find(([value]) => value === previewKind)?.[1]}
            </Badge>
          ) : null}
        </div>
        <Textarea
          id={inputId}
          ref={textareaRef}
          value={preview ?? text}
          disabled={pending}
          maxLength={8000}
          rows={4}
          className="max-h-56 min-h-28 resize-y border-0 bg-transparent p-4 leading-relaxed shadow-none focus-visible:ring-0 sm:p-5"
          placeholder="Fixed the login bug, met with design, need to finish the checklist by Friday…"
          onChange={(event) =>
            preview === null ? setText(event.target.value) : setPreview(event.target.value)
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              if (preview !== null || !aiConfigured) save();
              else polish();
            }
          }}
        />
        {operation === "polish" ? (
          <div className="my-2 space-y-2" role="status">
            <span className="sr-only">Polishing your text</span>
            <Skeleton className="h-2 w-3/4" />
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <p className="text-muted-foreground text-xs">
            {preview === null
              ? "Write a note to save, or a question to ask your log."
              : "Edit anything here before saving. Your original is kept."}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <CaptureAction
              label="Ask your log"
              detail="Ask about past work using the text above. Opens results without saving a note."
              icon={MessageSquareText}
              onClick={ask}
              disabled={pending || asking || (preview ?? text).trim().length < 2}
              busy={asking}
            />
            {preview !== null ? (
              <>
                <CaptureAction
                  label="Back to original"
                  detail="Return to your original wording."
                  icon={Undo2}
                  onClick={() => setPreview(null)}
                  disabled={pending || asking}
                />
                <CaptureAction
                  label="Approve & save"
                  detail="Save this approved version and keep your original note."
                  icon={Check}
                  onClick={save}
                  disabled={pending || asking || !preview.trim()}
                  busy={operation === "save"}
                />
              </>
            ) : (
              <>
                <CaptureAction
                  label="Save as is"
                  detail="Save the text above as a note without rewriting it."
                  icon={Save}
                  onClick={save}
                  disabled={pending || asking || !text.trim()}
                  busy={operation === "save"}
                />
                {aiConfigured ? (
                  <CaptureAction
                    label="Polish with AI"
                    detail="Improve the wording, then review it before saving."
                    icon={Sparkles}
                    onClick={polish}
                    disabled={pending || asking || !text.trim()}
                    busy={operation === "polish"}
                  />
                ) : null}
              </>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Your saved items" className="space-y-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter saved items"
        >
          <ListFilter className="text-muted-foreground mr-1 size-4" aria-hidden />
          {FILTERS.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}{" "}
              <span className="text-muted-foreground text-xs">
                {value === "all" ? feed.length : feed.filter((item) => item.type === value).length}
              </span>
            </Button>
          ))}
        </div>
        {visible.length ? (
          <ul className="bg-card divide-y rounded-xl border">
            {visible.map((item) => (
              <li key={item.id} className="flex items-center gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="hover:bg-muted/50 focus-visible:ring-ring min-w-0 flex-1 rounded-lg p-2 text-left outline-none focus-visible:ring-2"
                  aria-label={`Open ${FILTERS.find(([value]) => value === item.type)?.[1]}: ${item.text.slice(0, 70)}`}
                >
                  <div className="text-muted-foreground mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="outline">
                      {FILTERS.find(([value]) => value === item.type)?.[1]}
                    </Badge>
                    <time dateTime={item.at.toISOString()}>
                      {item.task ? item.task.from : formatTime(item.at, timeZone)}
                    </time>
                    {item.type === "log" ? (
                      <span>{log?.status === "approved" ? "Saved" : "Draft"}</span>
                    ) : item.entry?.polishedText ? (
                      <span>AI polished</span>
                    ) : null}
                    {item.task?.closed ? (
                      <span>{item.task.closed === "done" ? "Done" : "Dropped"}</span>
                    ) : null}
                    {item.task?.due ? (
                      <span className={item.task.overdue ? "text-destructive" : undefined}>
                        {item.task.due}
                      </span>
                    ) : null}
                  </div>
                  <p className="line-clamp-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                    {item.text.replace(/^#{1,6} /gm, "").replace(/\*\*/g, "")}
                  </p>
                </button>
                {item.task && !item.task.closed ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Mark done: ${item.task.text}`}
                    disabled={taskPending}
                    onClick={() =>
                      startTask(async () => {
                        try {
                          const result = await completeActionItemAction(item.id);
                          if (!result.ok) toast.error(result.error);
                          else toast.success("Marked done");
                        } catch {
                          toast.error("Couldn’t mark this done. Try again.");
                        }
                      })
                    }
                  >
                    <Check aria-hidden />
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Open full item"
                  onClick={() => setSelectedId(item.id)}
                >
                  <ChevronRight aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={NotebookPen}
            title={feed.length ? "No items match this filter" : "Your saved work shows up here"}
            description={
              feed.length
                ? "Choose another filter or capture something above."
                : "Type above, polish it if you like, and save. Notes, meetings, wins, and to-dos all live in this list."
            }
          />
        )}
      </section>

      <Dialog open={askOpen} onOpenChange={setAskOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Ask your log</DialogTitle>
            <DialogDescription>Results from your saved work across all days.</DialogDescription>
          </DialogHeader>
          <AskResults
            asked={asked}
            result={askResult}
            error={askError}
            pending={asking}
            aiConfigured={aiConfigured}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {selected?.type === "log" ? "Daily log" : selected?.task ? "To-do" : "Saved note"}
            </DialogTitle>
            <DialogDescription>Full details and options for this item.</DialogDescription>
          </DialogHeader>
          {selected?.type === "log" && log ? (
            <DailyLogCard
              embedded
              logDate={logDate}
              log={log}
              hasEntries={entries.length > 0}
              aiConfigured={aiConfigured}
            />
          ) : selected?.task ? (
            <div className="space-y-4">
              <OpenActionItems embedded items={[{ ...selected.task, text: selected.text }]} />
              {selected.entry ? (
                <details className="border-t pt-4">
                  <summary className="text-muted-foreground cursor-pointer text-sm">
                    Original note
                  </summary>
                  <ul>
                    <EntryItem entry={selected.entry} timeZone={timeZone} />
                  </ul>
                </details>
              ) : null}
            </div>
          ) : selected?.entry ? (
            <div className="space-y-4">
              {selected.entry.polishedText ? (
                <>
                  <MarkdownView markdown={selected.entry.polishedText} />
                  <p className="text-muted-foreground border-t pt-4 text-xs">
                    Original note (editing it clears the previous AI rewrite)
                  </p>
                </>
              ) : null}
              <ul>
                <EntryItem entry={selected.entry} timeZone={timeZone} />
              </ul>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
