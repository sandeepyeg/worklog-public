CREATE TYPE "public"."ai_purpose" AS ENUM('daily_log', 'standup', 'weekly', 'monthly', 'ask', 'transcribe');--> statement-breakpoint
CREATE TYPE "public"."ai_run_status" AS ENUM('success', 'error');--> statement-breakpoint
CREATE TYPE "public"."draft_status" AS ENUM('draft', 'approved');--> statement-breakpoint
CREATE TYPE "public"."entry_kind" AS ENUM('note', 'meeting', 'todo', 'win');--> statement-breakpoint
CREATE TYPE "public"."entry_source" AS ENUM('telegram', 'web', 'voice');--> statement-breakpoint
CREATE TYPE "public"."report_type" AS ENUM('standup', 'weekly', 'monthly');--> statement-breakpoint
CREATE TABLE "account" (
	"userId" text NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"providerAccountId" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "account_provider_providerAccountId_pk" PRIMARY KEY("provider","providerAccountId")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sessionToken" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"expires" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text,
	"emailVerified" timestamp,
	"image" text,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verificationToken" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp NOT NULL,
	CONSTRAINT "verificationToken_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
CREATE TABLE "action_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text" text NOT NULL,
	"source_entry_id" uuid,
	"due_date" date,
	"remind_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "action_items_text_length" CHECK (char_length("action_items"."text") between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" "ai_purpose" NOT NULL,
	"model" text NOT NULL,
	"input_chars" integer DEFAULT 0 NOT NULL,
	"output_chars" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"status" "ai_run_status" NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_runs_chars_non_negative" CHECK ("ai_runs"."input_chars" >= 0 and "ai_runs"."output_chars" >= 0),
	CONSTRAINT "ai_runs_error_code_length" CHECK (char_length("ai_runs"."error_code") <= 64)
);
--> statement-breakpoint
CREATE TABLE "daily_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"log_date" date NOT NULL,
	"content_md" text NOT NULL,
	"status" "draft_status" DEFAULT 'draft' NOT NULL,
	"model" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"entry_ids_used" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english'::regconfig, "daily_logs"."content_md")) STORED,
	CONSTRAINT "daily_logs_log_date_unique" UNIQUE("log_date")
);
--> statement-breakpoint
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"log_date" date NOT NULL,
	"source" "entry_source" NOT NULL,
	"kind" "entry_kind" DEFAULT 'note' NOT NULL,
	"raw_text" text NOT NULL,
	"edited_at" timestamp with time zone,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english'::regconfig, "entries"."raw_text")) STORED,
	CONSTRAINT "entries_raw_text_length" CHECK (char_length("entries"."raw_text") between 1 and 8000)
);
--> statement-breakpoint
CREATE TABLE "privacy_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"term" text NOT NULL,
	"replacement" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "privacy_terms_term_length" CHECK (char_length("privacy_terms"."term") between 1 and 200),
	CONSTRAINT "privacy_terms_replacement_length" CHECK (char_length("privacy_terms"."replacement") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "report_type" NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"content_md" text NOT NULL,
	"status" "draft_status" DEFAULT 'draft' NOT NULL,
	"model" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "reports_type_period_start_key" UNIQUE("type","period_start"),
	CONSTRAINT "reports_period_order" CHECK ("reports"."period_end" >= "reports"."period_start")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"timezone" text NOT NULL,
	"reminder_time" text DEFAULT '17:30' NOT NULL,
	"standup_time" text DEFAULT '09:30' NOT NULL,
	"weekly_report_day" smallint DEFAULT 5 NOT NULL,
	"weekly_report_time" text DEFAULT '16:00' NOT NULL,
	"monthly_report_time" text DEFAULT '16:00' NOT NULL,
	"skip_weekends" boolean DEFAULT true NOT NULL,
	"writing_style" text DEFAULT 'Concise, plain English. Short bullet points.' NOT NULL,
	"output_language" text DEFAULT 'English' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_singleton" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_reminder_time_format" CHECK ("settings"."reminder_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "settings_standup_time_format" CHECK ("settings"."standup_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "settings_weekly_report_time_format" CHECK ("settings"."weekly_report_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "settings_monthly_report_time_format" CHECK ("settings"."monthly_report_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "settings_weekly_report_day_range" CHECK ("settings"."weekly_report_day" between 0 and 6),
	CONSTRAINT "settings_writing_style_length" CHECK (char_length("settings"."writing_style") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "skip_days" (
	"date" date PRIMARY KEY NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skip_days_reason_length" CHECK (char_length("skip_days"."reason") <= 200)
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_source_entry_id_entries_id_fk" FOREIGN KEY ("source_entry_id") REFERENCES "public"."entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_items_open_remind_idx" ON "action_items" USING btree ("remind_at") WHERE "action_items"."done_at" is null;--> statement-breakpoint
CREATE INDEX "ai_runs_created_at_idx" ON "ai_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "daily_logs_search_idx" ON "daily_logs" USING gin ("search");--> statement-breakpoint
CREATE INDEX "entries_log_date_idx" ON "entries" USING btree ("log_date","created_at");--> statement-breakpoint
CREATE INDEX "entries_search_idx" ON "entries" USING gin ("search");--> statement-breakpoint
CREATE UNIQUE INDEX "privacy_terms_term_lower_key" ON "privacy_terms" USING btree (lower("term"));