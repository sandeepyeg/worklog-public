ALTER TYPE "public"."ai_purpose" ADD VALUE 'review';--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'rewrite';--> statement-breakpoint
ALTER TYPE "public"."report_type" ADD VALUE 'review';--> statement-breakpoint
CREATE TABLE "telegram_messages" (
	"message_id" bigint PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_messages_kind" CHECK ("telegram_messages"."kind" in ('report', 'daily_log'))
);
--> statement-breakpoint
ALTER TABLE "action_items" ADD COLUMN "dropped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "action_items" ADD COLUMN "nudge_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "entries_tags_idx" ON "entries" USING gin ("tags");