// Worker entry: Telegram bot (long polling) + scheduled jobs.
import type { Bot } from "grammy";

import { closeDb } from "@/db/client";
import { isConfigured } from "@/lib/env";
import { startBot } from "@/worker/bot";
import { startScheduler } from "@/worker/scheduler";

async function main() {
  let bot: Bot | null = null;
  if (isConfigured("telegram")) {
    bot = await startBot();
  } else {
    console.log(
      "[worker] Telegram is not configured (TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_USER_ID). Bot disabled; reports are still generated.",
    );
  }

  const scheduler = startScheduler(bot?.api ?? null);

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, shutting down`);
    await scheduler.stop();
    await bot?.stop();
    await closeDb();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error(
    `[worker] failed to start: ${error instanceof Error ? error.message : "unknown error"}`,
  );
  process.exit(1);
});
