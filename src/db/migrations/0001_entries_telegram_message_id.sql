ALTER TABLE "entries" ADD COLUMN "telegram_message_id" bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "entries_telegram_message_id_key" ON "entries" USING btree ("telegram_message_id");