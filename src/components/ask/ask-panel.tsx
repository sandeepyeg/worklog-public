"use client";

import { CalendarDays, FileText, NotebookPen, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";

import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatLogDate } from "@/lib/dates";
import { useFocusTarget } from "@/lib/focus-intent";
import { askAction } from "@/server/actions/ask";
import type { AskResult } from "@/server/services/search";

const HIGHLIGHT_RE = /⟦(.*?)⟧/g;

function Snippet({ text }: { text: string }) {
  const parts = text.split(HIGHLIGHT_RE);
  // split() with a capture group alternates plain text and matches.
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            className="text-foreground rounded-sm bg-amber-200/60 px-0.5 dark:bg-amber-400/25"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

const dayLabel = (date: string) =>
  formatLogDate(date, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

export function AskPanel({
  aiConfigured,
  projects,
  initialProject = "",
}: {
  aiConfigured: boolean;
  projects: string[];
  initialProject?: string;
}) {
  const projectId = useId();
  const [project, setProject] = useState(initialProject);
  const inputId = useId();
  const [question, setQuestion] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTarget("ask", inputRef);
  const [asked, setAsked] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function ask() {
    const value = question.trim();
    if (!value) return;
    setAsked(value);
    setError(null);
    startTransition(async () => {
      const response = await askAction(value, project || undefined);
      if (response.ok) setResult(response);
      else {
        setResult(null);
        setError(response.error);
      }
    });
  }

  return (
    <div className="space-y-6">
      <form
        role="search"
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask();
        }}
      >
        <Label htmlFor={inputId} className="sr-only">
          {aiConfigured ? "Ask a question about your log" : "Search your log"}
        </Label>
        {projects.length ? (
          <>
            <Label htmlFor={projectId} className="sr-only">
              Project
            </Label>
            <NativeSelect
              id={projectId}
              value={project}
              onChange={(event) => setProject(event.target.value)}
              className="max-w-36"
            >
              <NativeSelectOption value="">All notes</NativeSelectOption>
              {projects.map((tag) => (
                <NativeSelectOption key={tag} value={tag}>
                  #{tag}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </>
        ) : null}
        <div className="relative min-w-48 flex-1">
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <Input
            ref={inputRef}
            id={inputId}
            value={question}
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={
              aiConfigured ? "When did I fix the payment retry bug?" : "payment retry bug"
            }
            className="h-9 pl-8"
            autoComplete="off"
          />
        </div>
        <Button type="submit" size="lg" disabled={pending || question.trim().length < 2}>
          {aiConfigured ? <Sparkles aria-hidden /> : <Search aria-hidden />}
          {aiConfigured ? "Ask" : "Search"}
        </Button>
      </form>

      <AskResults
        asked={asked}
        result={result}
        error={error}
        pending={pending}
        aiConfigured={aiConfigured}
      />
    </div>
  );
}

export function AskResults({
  asked,
  result,
  error,
  pending,
  aiConfigured,
}: {
  asked: string;
  result: AskResult | null;
  error: string | null;
  pending: boolean;
  aiConfigured: boolean;
}) {
  return (
    <div aria-live="polite" className="space-y-6">
      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      {pending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Searching…</span>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : result ? (
        <>
          {result.answer || result.aiError ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                  <Sparkles aria-hidden className="size-4" />
                  {asked}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {result.answer ? (
                  <p className="leading-relaxed whitespace-pre-wrap">{result.answer}</p>
                ) : (
                  <p className="text-destructive text-sm">{result.aiError}</p>
                )}
                {result.sourceDates.length ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground text-xs">From</span>
                    {result.sourceDates.map((date) => (
                      <Badge
                        key={date}
                        variant="outline"
                        render={<Link href={`/today?date=${date}`} />}
                      >
                        <CalendarDays aria-hidden />
                        {dayLabel(date)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <section aria-labelledby="matches-heading" className="space-y-3">
            <h2 id="matches-heading" className="text-muted-foreground text-sm font-medium">
              {result.hits.length
                ? `Matching notes (${result.hits.length})`
                : "No notes matched those words"}
            </h2>
            {result.hits.length ? (
              <ol className="divide-y rounded-xl border">
                {result.hits.map((hit) => (
                  <li key={`${hit.kind}-${hit.id}`}>
                    <Link
                      href={`/today?date=${hit.logDate}`}
                      className="hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-ring flex gap-3 px-4 py-3 text-sm outline-none focus-visible:ring-2"
                    >
                      {hit.kind === "log" ? (
                        <FileText
                          aria-label="Daily log"
                          className="text-muted-foreground mt-0.5 size-4 shrink-0"
                        />
                      ) : (
                        <NotebookPen
                          aria-label="Note"
                          className="text-muted-foreground mt-0.5 size-4 shrink-0"
                        />
                      )}
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="text-muted-foreground block text-xs">
                          {dayLabel(hit.logDate)}
                        </span>
                        <span className="block break-words">
                          <Snippet text={hit.snippet} />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        </>
      ) : (
        <EmptyState
          icon={aiConfigured ? Sparkles : Search}
          title={aiConfigured ? "Ask your log anything" : "Search your log"}
          description={
            aiConfigured
              ? "Try “when did I fix the payment retry bug?” or “what did I ship last week?”. Answers link to the days they came from."
              : "Find any note or daily log by its words. Add GEMINI_API_KEY to get written answers too."
          }
        />
      )}
    </div>
  );
}
