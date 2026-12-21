import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { todayLogDate, type LogDate } from "@/lib/dates";
import { questionDateRange, type DateRange } from "@/lib/question-dates";
import { markdownToPlainText } from "@/lib/markdown";
import { generateJson, isAiConfigured } from "@/server/ai/gemini";
import { askPrompt, askSchema } from "@/server/ai/prompts";
import { getSettings } from "@/server/services/settings";

// Full-text search over raw notes and daily logs (generated tsvector columns +
// GIN indexes), plus "Ask your log", which answers from the best matches.

export const questionSchema = z.string().trim().min(2, "Type a question or some words").max(500);

/** Markers around matched words in snippets (rendered as <mark>). */
export const HIGHLIGHT_START = "⟦";
export const HIGHLIGHT_END = "⟧";

export type SearchHit = {
  kind: "entry" | "log";
  id: string;
  logDate: LogDate;
  snippet: string;
  rank: number;
};

// Any word may match (OR), ranked by how many and how closely. Stop words drop out.
const tsQuery = (text: string) => sql`(
  select to_tsquery('english', string_agg(quote_literal(lexeme), ' | '))
  from unnest(tsvector_to_array(to_tsvector('english', ${text}))) as lexeme
)`;

const HEADLINE_OPTIONS = `StartSel=${HIGHLIGHT_START}, StopSel=${HIGHLIGHT_END}, MaxWords=30, MinWords=10, MaxFragments=2, FragmentDelimiter=" … "`;

/** Full-text search. With a project, only that project's notes are searched. */
export async function searchLog(
  text: string,
  limit = 20,
  project?: string,
  range?: DateRange,
): Promise<SearchHit[]> {
  const query = questionSchema.parse(text);
  const db = getDb();
  const entryDates = range ? sql`and e.log_date between ${range.from} and ${range.to}` : sql``;
  const logDates = range ? sql`and d.log_date between ${range.from} and ${range.to}` : sql``;
  const projectFilter = project ? sql`and e.tags @> array[${project}]::text[]` : sql``;

  const entryHits = await db.execute<{
    id: string;
    log_date: string;
    snippet: string;
    rank: number;
  }>(sql`
    with q as (select ${tsQuery(query)} as query)
    select e.id, e.log_date::text as log_date,
           ts_headline('english', coalesce(e.polished_text, e.raw_text), q.query, ${HEADLINE_OPTIONS}) as snippet,
           ts_rank_cd(e.search, q.query) as rank
    from entries e, q
    where q.query is not null and e.search @@ q.query ${projectFilter} ${entryDates}
    order by rank desc, e.log_date desc
    limit ${limit}
  `);
  // Daily logs aren't tagged, so a project search covers notes only.
  const logHits = project
    ? []
    : await db.execute<{
        id: string;
        log_date: string;
        snippet: string;
        rank: number;
      }>(sql`
    with q as (select ${tsQuery(query)} as query)
    select d.id, d.log_date::text as log_date,
           ts_headline('english', d.content_md, q.query, ${HEADLINE_OPTIONS}) as snippet,
           ts_rank_cd(d.search, q.query) as rank
    from daily_logs d, q
    where q.query is not null and d.search @@ q.query ${logDates}
    order by rank desc, d.log_date desc
    limit ${Math.ceil(limit / 2)}
  `);

  return [
    ...entryHits.map((r) => ({
      kind: "entry" as const,
      id: r.id,
      logDate: r.log_date,
      snippet: r.snippet,
      rank: Number(r.rank),
    })),
    ...logHits.map((r) => ({
      kind: "log" as const,
      id: r.id,
      logDate: r.log_date,
      snippet: markdownToPlainText(r.snippet).replace(/\s+/g, " "),
      rank: Number(r.rank),
    })),
  ].sort((a, b) => b.rank - a.rank || b.logDate.localeCompare(a.logDate));
}

export type AskResult = {
  answer: string | null;
  sourceDates: LogDate[];
  hits: SearchHit[];
  aiError?: string;
};

const MAX_CONTEXT_CHARS = 24_000;
/** Answer from full matches and the requested period, with recent notes as a fallback. */
export async function askLog(question: string, project?: string): Promise<AskResult> {
  const settings = await getSettings();
  const today = todayLogDate(settings.timezone);
  const range = questionDateRange(question, today);
  const hits = await searchLog(question, 30, project, range);
  if (!isAiConfigured()) return { answer: null, sourceDates: [], hits };

  const db = getDb();
  const entryIds = hits.filter((h) => h.kind === "entry").map((h) => sql`${h.id}::uuid`);
  const logIds = hits.filter((h) => h.kind === "log").map((h) => sql`${h.id}::uuid`);
  const matched = [
    ...(entryIds.length
      ? await db.execute<{ id: string; log_date: string; text: string }>(sql`
      select id::text, log_date::text, coalesce(polished_text, raw_text) as text from entries
      where id in (${sql.join(entryIds, sql`, `)})`)
      : []),
    ...(logIds.length
      ? await db.execute<{ id: string; log_date: string; text: string }>(sql`
      select id::text, log_date::text, content_md as text from daily_logs
      where id in (${sql.join(logIds, sql`, `)})`)
      : []),
  ];
  const byId = new Map(matched.map((m) => [m.id, m]));

  const projectFilter = project ? sql`and tags @> array[${project}]::text[]` : sql``;
  const dates = range ? sql`and log_date between ${range.from} and ${range.to}` : sql``;
  // Include raw notes too: a day needn't have an AI draft to be answerable.
  const context = await db.execute<{ id: string; log_date: string; text: string }>(sql`
    select id::text, log_date::text, coalesce(polished_text, raw_text) as text from entries
    where true ${projectFilter} ${dates}
    order by log_date desc, created_at desc limit ${range ? 500 : 40}`);
  const logs = project
    ? []
    : await db.execute<{ id: string; log_date: string; text: string }>(sql`
    select id::text, log_date::text, content_md as text from daily_logs
    where true ${dates} order by log_date desc limit ${range ? 100 : 10}`);

  const seen = new Set<string>();
  const trimmed: { logDate: LogDate; text: string }[] = [];
  let budget = MAX_CONTEXT_CHARS;
  let incomplete = context.length === (range ? 500 : 40) || logs.length === (range ? 100 : 10);
  for (const source of [
    ...hits.map((h) => byId.get(h.id)).filter((s) => s !== undefined),
    ...context,
    ...logs,
  ]) {
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    if (source.text.length > budget) {
      incomplete = true;
      if (!trimmed.length && budget > 0) {
        trimmed.push({
          logDate: source.log_date,
          text: `${source.text.slice(0, budget)}\n[Record truncated]`,
        });
        budget = 0;
      }
      continue; // One large source mustn't exclude every smaller source after it.
    }
    trimmed.push({ logDate: source.log_date, text: source.text });
    budget -= source.text.length;
  }
  if (!trimmed.length) {
    return {
      answer: range
        ? "There are no notes in that period."
        : "There are no notes to answer from yet.",
      sourceDates: [],
      hits,
    };
  }

  try {
    const result = await generateJson({
      purpose: "ask",
      schema: askSchema,
      temperature: 0.2,
      ...askPrompt({
        question,
        today,
        contextNote: [
          range ? `Requested period: ${range.from} to ${range.to}.` : "",
          incomplete
            ? "Context is a selection of records, not a complete history. Do not claim exhaustive totals or that unmentioned work did not happen."
            : "",
        ]
          .filter(Boolean)
          .join(" "),
        sources: trimmed,
        settings,
      }),
    });
    // Only link to days that were actually in the context.
    const known = new Set(trimmed.map((s) => s.logDate));
    const sourceDates = [...new Set(result.sourceDates.filter((d) => known.has(d)))]
      .sort()
      .reverse();
    return { answer: result.answer, sourceDates, hits };
  } catch (error) {
    return {
      answer: null,
      sourceDates: [],
      hits,
      aiError: error instanceof Error ? error.message : "AI error",
    };
  }
}
