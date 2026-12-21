ALTER TABLE "entries" ADD COLUMN "polished_text" text;
--> statement-breakpoint
ALTER TABLE "entries" drop column "search";--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english'::regconfig, "entries"."raw_text" || ' ' || coalesce("entries"."polished_text", ''))) STORED;
--> statement-breakpoint
CREATE INDEX "entries_search_idx" ON "entries" USING gin ("search");
