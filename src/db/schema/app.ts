// Application tables. See plan.md §6.
import { sql, type SQL } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const logDate = (name: string) => date(name, { mode: "string" });

/** Postgres check that a text column holds a 24h "HH:MM" time. */
const isHhMm = (column: SQL | AnyPgColumn) => sql`${column} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`;

// ── Enums ────────────────────────────────────────────────

export const entrySource = pgEnum("entry_source", ["telegram", "web", "voice", "mcp"]);
export const entryKind = pgEnum("entry_kind", ["note", "meeting", "todo", "win"]);
export const draftStatus = pgEnum("draft_status", ["draft", "approved"]);
export const reportType = pgEnum("report_type", ["standup", "weekly", "monthly", "review"]);
export const aiPurpose = pgEnum("ai_purpose", [
  "daily_log",
  "standup",
  "weekly",
  "monthly",
  "ask",
  "transcribe",
  "review",
  "rewrite",
]);
export const aiRunStatus = pgEnum("ai_run_status", ["success", "error"]);

// ── Tables ───────────────────────────────────────────────

/** Raw notes exactly as the user wrote them. Never overwritten by AI output. */
export const entries = pgTable(
  "entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    logDate: logDate("log_date").notNull(),
    source: entrySource("source").notNull(),
    kind: entryKind("kind").notNull().default("note"),
    /** Provenance for explicitly requested AI-tool captures. */
    sourceClient: text("source_client"),
    sourceUrl: text("source_url"),
    /** Immutable fingerprint used to reject conflicting MCP retries. Never contains note text. */
    mcpPayloadHash: text("mcp_payload_hash"),
    rawText: text("raw_text").notNull(),
    /** An approved AI rewrite; the original stays in raw_text. */
    polishedText: text("polished_text"),
    editedAt: timestamptz("edited_at"),
    /** The Telegram message this entry came from, so edits in Telegram can update it. */
    telegramMessageId: bigint("telegram_message_id", { mode: "number" }),
    /** #hashtags in the note, lowercased without "#" (projects). */
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    search: tsvector("search").generatedAlwaysAs(
      (): SQL =>
        sql`to_tsvector('english'::regconfig, ${entries.rawText} || ' ' || coalesce(${entries.polishedText}, ''))`,
    ),
  },
  (t) => [
    index("entries_log_date_idx").on(t.logDate, t.createdAt),
    index("entries_search_idx").using("gin", t.search),
    uniqueIndex("entries_telegram_message_id_key").on(t.telegramMessageId),
    index("entries_tags_idx").using("gin", t.tags),
    check("entries_raw_text_length", sql`char_length(${t.rawText}) between 1 and 8000`),
  ],
);

/** AI-written daily log (a draft until approved). One per log date. */
export const dailyLogs = pgTable(
  "daily_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    logDate: logDate("log_date").notNull().unique(),
    contentMd: text("content_md").notNull(),
    status: draftStatus("status").notNull().default("draft"),
    model: text("model"),
    generatedAt: timestamptz("generated_at").notNull().defaultNow(),
    editedAt: timestamptz("edited_at"),
    entryIdsUsed: uuid("entry_ids_used")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    search: tsvector("search").generatedAlwaysAs(
      (): SQL => sql`to_tsvector('english'::regconfig, ${dailyLogs.contentMd})`,
    ),
  },
  (t) => [index("daily_logs_search_idx").using("gin", t.search)],
);

/** Standups, weekly summaries, and monthly wins. */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: reportType("type").notNull(),
    periodStart: logDate("period_start").notNull(),
    periodEnd: logDate("period_end").notNull(),
    contentMd: text("content_md").notNull(),
    status: draftStatus("status").notNull().default("draft"),
    model: text("model"),
    generatedAt: timestamptz("generated_at").notNull().defaultNow(),
    editedAt: timestamptz("edited_at"),
  },
  (t) => [
    unique("reports_type_period_start_key").on(t.type, t.periodStart),
    check("reports_period_order", sql`${t.periodEnd} >= ${t.periodStart}`),
  ],
);

export const actionItems = pgTable(
  "action_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    text: text("text").notNull(),
    sourceEntryId: uuid("source_entry_id").references(() => entries.id, {
      onDelete: "set null",
    }),
    dueDate: logDate("due_date"),
    remindAt: timestamptz("remind_at"),
    doneAt: timestamptz("done_at"),
    /** Set when the user drops an item that is no longer relevant. */
    droppedAt: timestamptz("dropped_at"),
    /** How many times the bot has nudged about this item. */
    nudgeCount: integer("nudge_count").notNull().default(0),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("action_items_open_remind_idx")
      .on(t.remindAt)
      .where(sql`${t.doneAt} is null`),
    check("action_items_text_length", sql`char_length(${t.text}) between 1 and 1000`),
  ],
);

/** Days with no reminders or standups (leave, holidays). */
export const skipDays = pgTable(
  "skip_days",
  {
    date: logDate("date").primaryKey(),
    reason: text("reason"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [check("skip_days_reason_length", sql`char_length(${t.reason}) <= 200`)],
);

/** Terms swapped out before any text is sent to the AI (see src/lib/privacy.ts). */
export const privacyTerms = pgTable(
  "privacy_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    term: text("term").notNull(),
    replacement: text("replacement").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("privacy_terms_term_lower_key").on(sql`lower(${t.term})`),
    check("privacy_terms_term_length", sql`char_length(${t.term}) between 1 and 200`),
    check("privacy_terms_replacement_length", sql`char_length(${t.replacement}) between 1 and 200`),
  ],
);

/** Single-row table (id is always 1). Created on first read by the settings service. */
export const settings = pgTable(
  "settings",
  {
    id: smallint("id").primaryKey().default(1),
    timezone: text("timezone").notNull(),
    reminderTime: text("reminder_time").notNull().default("17:30"),
    standupTime: text("standup_time").notNull().default("09:30"),
    /** 0 = Sunday … 6 = Saturday. */
    weeklyReportDay: smallint("weekly_report_day").notNull().default(5),
    weeklyReportTime: text("weekly_report_time").notNull().default("16:00"),
    /** Sent on the last day of the month. */
    monthlyReportTime: text("monthly_report_time").notNull().default("16:00"),
    skipWeekends: boolean("skip_weekends").notNull().default(true),
    writingStyle: text("writing_style")
      .notNull()
      .default("Concise, plain English. Short bullet points."),
    outputLanguage: text("output_language").notNull().default("English"),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("settings_singleton", sql`${t.id} = 1`),
    check("settings_reminder_time_format", isHhMm(t.reminderTime)),
    check("settings_standup_time_format", isHhMm(t.standupTime)),
    check("settings_weekly_report_time_format", isHhMm(t.weeklyReportTime)),
    check("settings_monthly_report_time_format", isHhMm(t.monthlyReportTime)),
    check("settings_weekly_report_day_range", sql`${t.weeklyReportDay} between 0 and 6`),
    check("settings_writing_style_length", sql`char_length(${t.writingStyle}) <= 2000`),
  ],
);

/** AI usage metadata. Never stores prompt or response text. */
export const aiRuns = pgTable(
  "ai_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    purpose: aiPurpose("purpose").notNull(),
    model: text("model").notNull(),
    inputChars: integer("input_chars").notNull().default(0),
    outputChars: integer("output_chars").notNull().default(0),
    durationMs: integer("duration_ms"),
    status: aiRunStatus("status").notNull(),
    /** Short machine-readable code such as "rate_limited"; no message text. */
    errorCode: text("error_code"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("ai_runs_created_at_idx").on(t.createdAt),
    check("ai_runs_chars_non_negative", sql`${t.inputChars} >= 0 and ${t.outputChars} >= 0`),
    check("ai_runs_error_code_length", sql`char_length(${t.errorCode}) <= 64`),
  ],
);

/**
 * One row per scheduled job run (e.g. evening_reminder for 2026-09-30). Claimed
 * before execution with an expiring lease; successful runs stay completed.
 */
export const jobRuns = pgTable(
  "job_runs",
  {
    job: text("job").notNull(),
    runKey: text("run_key").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    leaseToken: uuid("lease_token").notNull().defaultRandom(),
    // Existing runs and explicit "done" claims are completed by default.
    // The scheduler explicitly inserts null while work is in progress.
    completedAt: timestamptz("completed_at").defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.job, t.runKey] })],
);

/**
 * Telegram messages the bot sent that hold a report or daily log, so a reply or a
 * style button on that message can rewrite the right one.
 */
export const telegramMessages = pgTable(
  "telegram_messages",
  {
    messageId: bigint("message_id", { mode: "number" }).primaryKey(),
    kind: text("kind").notNull(),
    /** Report id, or the log date for a daily log. */
    ref: text("ref").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [check("telegram_messages_kind", sql`${t.kind} in ('report', 'daily_log')`)],
);
