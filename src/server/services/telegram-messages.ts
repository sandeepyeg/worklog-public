import "server-only";

import { eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { telegramMessages } from "@/db/schema";

export type TelegramMessageRef = { kind: "report" | "daily_log"; ref: string };

/** Remember which bot messages hold a report or daily log. */
export async function rememberMessages(messageIds: number[], target: TelegramMessageRef) {
  if (!messageIds.length) return;
  await getDb()
    .insert(telegramMessages)
    .values(messageIds.map((messageId) => ({ messageId, ...target })))
    .onConflictDoNothing();
}

export async function findMessage(messageId: number): Promise<TelegramMessageRef | null> {
  const [row] = await getDb()
    .select({ kind: telegramMessages.kind, ref: telegramMessages.ref })
    .from(telegramMessages)
    .where(eq(telegramMessages.messageId, messageId));
  return row ? (row as TelegramMessageRef) : null;
}
