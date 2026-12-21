import "server-only";

import { InlineKeyboard, type Api } from "grammy";

import { formatLogDate, formatTime, toLogDate, type LogDate } from "@/lib/dates";
import { env } from "@/lib/env";
import { markdownToPlainText } from "@/lib/markdown";
import { STYLE_PRESETS } from "@/lib/styles";
import type { ActionItem } from "@/server/services/action-items";
import type { Entry } from "@/server/services/entries";

// Message text shared by bot handlers and scheduled jobs. Plain text only (no
// parse_mode), so user content never needs escaping and copy-paste stays clean.

export const TELEGRAM_MAX = 4096;

const KIND_LABEL: Record<Entry["kind"], string> = {
  note: "",
  meeting: "[mtg] ",
  todo: "[todo] ",
  win: "[win] ",
};

export function preview(text: string, max = 60) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function entriesList(entries: Entry[], timeZone: string) {
  return entries
    .map((e) => `${formatTime(e.createdAt, timeZone)}  ${KIND_LABEL[e.kind]}${e.rawText}`)
    .join("\n");
}

/** Split long text on line breaks so each part fits in one Telegram message. */
export function chunkText(text: string, max = TELEGRAM_MAX): string[] {
  if (text.length <= max) return [text];
  const chunks: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    const piece = line.length > max ? line.slice(0, max - 1) + "…" : line;
    if (current && current.length + piece.length + 1 > max) {
      chunks.push(current);
      current = piece;
    } else {
      current = current ? `${current}\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Send to the owner's private chat, splitting long text. Returns the sent message ids. */
export async function sendToOwner(
  api: Api,
  text: string,
  options?: { reply_markup?: InlineKeyboard },
): Promise<number[]> {
  const chatId = env.telegram().TELEGRAM_ALLOWED_USER_ID;
  const parts = chunkText(text);
  const ids: number[] = [];
  for (const [i, part] of parts.entries()) {
    // Buttons go on the last part only.
    const sent = await api.sendMessage(chatId, part, i === parts.length - 1 ? options : undefined);
    ids.push(sent.message_id);
  }
  return ids;
}

export function reportMessage(title: string, contentMd: string) {
  return `${title}\n\n${markdownToPlainText(contentMd)}`;
}

export function dailyLogMessage(logDate: LogDate, contentMd: string) {
  return `${reportMessage(`Daily log · ${formatLogDate(logDate)}`, contentMd)}\n\n(Draft. Approve or edit it in the web app.)`;
}

// ── Rewrite buttons under reports and daily logs ─────────

export const STYLE_CALLBACK_PREFIX = "style:";

export function styleKeyboard() {
  const keyboard = new InlineKeyboard();
  for (const [key, preset] of Object.entries(STYLE_PRESETS)) {
    keyboard.text(preset.label, `${STYLE_CALLBACK_PREFIX}${key}`);
  }
  return keyboard;
}

export const REWRITE_HINT = "Tap a button, or reply to this message with how to change it.";

// ── Action items ─────────────────────────────────────────

export const ACTION_CALLBACK = { done: "done:", snooze: "snz:", drop: "drop:" } as const;

function dueLabel(item: ActionItem, today: LogDate, timeZone: string) {
  const short = (d: LogDate) =>
    formatLogDate(d, { weekday: "short", month: "short", day: "numeric" });
  if (item.dueDate) {
    if (item.dueDate < today) return `overdue, was due ${short(item.dueDate)}`;
    if (item.dueDate === today) return "due today";
    return `due ${short(item.dueDate)}`;
  }
  return `from ${formatLogDate(toLogDate(item.createdAt, timeZone), { weekday: "short" })}`;
}

/** One row per item: ✓ Done · 💤 1 week · ✕ Drop. Items nudged often are asked "still relevant?". */
export function actionItemsMessage(
  items: ActionItem[],
  heading: string,
  timeZone: string,
  today: LogDate,
  stillRelevantAfter = Infinity,
) {
  const keyboard = new InlineKeyboard();
  for (const [i, item] of items.slice(0, 15).entries()) {
    if (i > 0) keyboard.row(); // no trailing empty row
    keyboard
      .text(`✓ ${preview(item.text, 28)}`, `${ACTION_CALLBACK.done}${item.id}`)
      .text("💤 1w", `${ACTION_CALLBACK.snooze}${item.id}`)
      .text("✕", `${ACTION_CALLBACK.drop}${item.id}`);
  }

  const line = (item: ActionItem) => `• ${item.text} (${dueLabel(item, today, timeZone)})`;
  const fresh = items.filter((i) => i.nudgeCount < stillRelevantAfter);
  const stale = items.filter((i) => i.nudgeCount >= stillRelevantAfter);
  const parts = [];
  if (fresh.length) parts.push(`${heading}\n\n${fresh.map(line).join("\n")}`);
  if (stale.length) {
    parts.push(
      `Still relevant? I've asked about these a few times:\n\n${stale.map(line).join("\n")}`,
    );
  }
  parts.push("✓ done · 💤 snooze a week · ✕ drop");
  return { text: parts.join("\n\n"), keyboard };
}
