ALTER TYPE "public"."entry_source" ADD VALUE 'mcp';--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "source_client" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "mcp_payload_hash" text;