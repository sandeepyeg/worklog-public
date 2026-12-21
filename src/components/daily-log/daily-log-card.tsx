"use client";

import { Check, Ellipsis, Pencil, RefreshCw, Sparkles } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { CopyDownload } from "@/components/copy-download";
import { MarkdownView } from "@/components/markdown-view";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { STYLE_PRESETS, type StylePreset } from "@/lib/styles";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/server/actions/entries";
import {
  approveDailyLogAction,
  generateDailyLogAction,
  saveDailyLogAction,
} from "@/server/actions/daily-logs";
import { rewriteDailyLogAction } from "@/server/actions/rewrite";

export type DailyLogView = {
  contentMd: string;
  status: "draft" | "approved";
  edited: boolean;
  stale: boolean;
};

function GeneratingSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Writing the log…</span>
      {[40, 90, 75, 30, 85].map((w, i) => (
        <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

export function DailyLogCard({
  logDate,
  log,
  hasEntries,
  aiConfigured,
  autoGenerating = false,
  embedded = false,
}: {
  logDate: string;
  log: DailyLogView | null;
  hasEntries: boolean;
  aiConfigured: boolean;
  autoGenerating?: boolean;
  embedded?: boolean;
}) {
  const editorId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [pending, startTransition] = useTransition();
  const [generating, setGenerating] = useState(false);
  const busy = pending || autoGenerating;
  const writing = generating || autoGenerating;

  function run(action: () => Promise<ActionResult>, success: string, after?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          toast.success(success);
          after?.();
        } else {
          toast.error(result.error);
        }
      } catch {
        toast.error("Couldn’t save the daily log. Try again.");
      }
    });
  }

  function generate() {
    setConfirmRegenerate(false);
    setGenerating(true);
    startTransition(async () => {
      try {
        const result = await generateDailyLogAction(logDate);
        if (result.ok) toast.success("Daily log polished");
        else toast.error(result.error);
      } catch {
        toast.error("Couldn’t polish the daily log. Try again.");
      } finally {
        setGenerating(false);
      }
    });
  }

  if (!hasEntries && !log) return null;

  const description = !aiConfigured
    ? "AI summaries aren’t available right now. Your notes are still saved."
    : log
      ? log.status === "approved"
        ? "Saved. Your original notes are always kept."
        : "A polished draft from your notes. Approve it when you’re happy."
      : "Polish your notes into a clear summary. You don’t need to write them again.";

  const Container = embedded ? "div" : Card;

  return (
    <Container className={embedded ? "space-y-6" : undefined} aria-busy={busy || undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles aria-hidden className="text-muted-foreground size-4" />
          Your daily log
          {log ? (
            <Badge variant={log.status === "approved" ? "default" : "secondary"}>
              {log.status === "approved" ? "Saved" : "Preview"}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {log && !editing ? (
          <CardAction className="flex items-center gap-1">
            <CopyDownload markdown={log.contentMd} filename={`worklog-${logDate}.md`} />
          </CardAction>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        {log?.stale && aiConfigured && !editing && !writing ? (
          <p className="bg-muted text-muted-foreground rounded-md px-3 py-2 text-xs">
            Your notes changed since this summary. Choose Update from notes to include them.
          </p>
        ) : null}

        {writing ? (
          <GeneratingSkeleton />
        ) : editing ? (
          <div className="space-y-2">
            <Label htmlFor={editorId} className="sr-only">
              Edit daily log
            </Label>
            <Textarea
              id={editorId}
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setEditing(false);
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  run(
                    () => saveDailyLogAction(logDate, draft),
                    "Log saved",
                    () => setEditing(false),
                  );
                }
              }}
              rows={12}
              className="font-mono text-sm"
            />
            <p className="text-muted-foreground text-xs">
              Use <code>## Heading</code>, <code>- bullet</code>, and <code>- [ ] item</code>.
            </p>
          </div>
        ) : log ? (
          <MarkdownView markdown={log.contentMd} />
        ) : null}
      </CardContent>

      {aiConfigured || log ? (
        <CardFooter className="flex flex-wrap justify-end gap-2">
          {editing ? (
            <>
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  run(
                    () => saveDailyLogAction(logDate, draft),
                    "Log saved",
                    () => setEditing(false),
                  )
                }
                disabled={busy || !draft.trim()}
              >
                Save
              </Button>
            </>
          ) : log ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(log.contentMd);
                  setEditing(true);
                }}
                disabled={busy}
              >
                <Pencil aria-hidden />
                Edit
              </Button>
              {aiConfigured ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label="More summary options"
                      >
                        <Ellipsis aria-hidden />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end">
                    {aiConfigured
                      ? (Object.keys(STYLE_PRESETS) as StylePreset[]).map((preset) => (
                          <DropdownMenuItem
                            key={preset}
                            onClick={() =>
                              run(() => rewriteDailyLogAction(logDate, preset), "Summary rewritten")
                            }
                          >
                            {STYLE_PRESETS[preset].label}
                          </DropdownMenuItem>
                        ))
                      : null}
                    {aiConfigured && hasEntries ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() =>
                            log.edited || log.status === "approved"
                              ? setConfirmRegenerate(true)
                              : generate()
                          }
                        >
                          <RefreshCw aria-hidden /> Update from notes
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {log.status === "draft" ? (
                <Button
                  onClick={() => run(() => approveDailyLogAction(logDate), "Daily log saved")}
                  disabled={busy}
                >
                  <Check aria-hidden /> Approve &amp; save
                </Button>
              ) : null}
            </>
          ) : (
            <Button onClick={generate} disabled={busy}>
              <Sparkles aria-hidden />
              {writing ? "Polishing…" : "Polish with AI"}
            </Button>
          )}
        </CardFooter>
      ) : null}

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace this summary?</AlertDialogTitle>
            <AlertDialogDescription>
              This makes a new draft from your notes and replaces your saved version or manual
              edits. Your original notes stay safe.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep summary</AlertDialogCancel>
            <Button variant="destructive" onClick={generate}>
              Make new draft
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Container>
  );
}
