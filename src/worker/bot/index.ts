import "server-only";

import { Bot, GrammyError, HttpError, type Context } from "grammy";
import { z, ZodError } from "zod";

import { formatLogDate, todayLogDate, toLogDate } from "@/lib/dates";
import { env } from "@/lib/env";
import { parseSkipCommand } from "@/lib/skip-days";
import { AiError, isAiConfigured } from "@/server/ai/gemini";
import { isStylePreset } from "@/lib/styles";
import {
  dropActionItem,
  listOpenActionItems,
  markActionItemDone,
  snoozeActionItem,
  STILL_RELEVANT_AFTER,
} from "@/server/services/action-items";
import { ensureDailyLog } from "@/server/services/daily-logs";
import {
  createEntry,
  deleteEntry,
  getEntryByTelegramMessageId,
  getLatestEntry,
  listEntriesForDate,
  updateEntryText,
} from "@/server/services/entries";
import { claimJobRun } from "@/server/services/job-runs";
import { presetInstruction, rewriteDailyLog, rewriteReport } from "@/server/services/rewrite";
import { findMessage, type TelegramMessageRef } from "@/server/services/telegram-messages";
import { getSettings } from "@/server/services/settings";
import { addSkipDays, clearSkipDaysFrom } from "@/server/services/skip-days";
import { sendDailyLog, sendReport } from "@/worker/send";
import {
  actionItemsMessage,
  ACTION_CALLBACK,
  STYLE_CALLBACK_PREFIX,
  entriesList,
  preview,
  sendToOwner,
} from "@/worker/messages";

export const EVENING_REMINDER_JOB = "evening_reminder";

const HELP = [
  "Send me anything and I'll save it to today's log.",
  "",
  "Tags (optional):",
  "  mtg: a meeting note",
  "  todo: an action item",
  "  win: a highlight",
  "",
  "Fix a note: edit the message, or send  edit: new text",
  "  (reply to a note to fix that one; otherwise the last note)",
  "Remove the last note: /undo",
  "See today's notes: /today",
  "Open action items: /todos",
  "",
  "Finished for the day? Send  done  and I'll write up the log.",
  "Days off: off tomorrow · off friday · off until monday · off 3 days · back",
].join("\n");

const COMMANDS = [
  { command: "today", description: "Show today's notes" },
  { command: "todos", description: "Open action items" },
  { command: "undo", description: "Remove the last note" },
  { command: "help", description: "How to use this bot" },
];

const EDIT_RE = /^edit\s*:\s*/i;
const DONE_RE = /^(done|nope|no|nah|nothing( else)?|that'?s it|all good|finished)[.!]*$/i;

/** Acknowledge with a reaction instead of a chat message; fall back to text. */
async function acknowledge(ctx: Context, emoji: "👍" | "✍", fallback: string) {
  try {
    await ctx.react(emoji);
  } catch {
    await ctx.reply(fallback);
  }
}

/** Error description without message content (never log note text). */
export function describeError(error: unknown): string {
  if (error instanceof GrammyError)
    return `Telegram API error ${error.error_code} in ${error.method}`;
  if (error instanceof HttpError) return "Network error talking to Telegram";
  if (error instanceof AiError) return `AI error (${error.code})`;
  if (error instanceof Error)
    return `${error.name}${"code" in error ? ` (${String(error.code)})` : ""}`;
  return "Unknown error";
}

function formatDates(dates: string[]) {
  const label = (d: string) =>
    formatLogDate(d, { weekday: "short", month: "short", day: "numeric" });
  return dates.length === 1 ? label(dates[0]) : `${label(dates[0])} – ${label(dates.at(-1)!)}`;
}

/** "done" after the evening reminder: write the log and send it. */
async function finishDay(ctx: Context) {
  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  // Also counts as answering today's reminder, so it won't be sent later.
  await claimJobRun(EVENING_REMINDER_JOB, today);

  const entries = await listEntriesForDate(today);
  if (!entries.length) {
    await ctx.reply("Okay, nothing logged today. Have a good evening!");
    return;
  }
  if (!isAiConfigured()) {
    await ctx.reply(
      `Got it: ${entries.length} notes saved for today. (Add GEMINI_API_KEY to get a written log.)`,
    );
    return;
  }
  await ctx.replyWithChatAction("typing");
  const log = await ensureDailyLog(today);
  if (log) await sendDailyLog(ctx.api, today, log);
}

/** Rewrite the report or daily log held in a bot message, and send the new version. */
async function rewriteFromTelegram(ctx: Context, target: TelegramMessageRef, instruction: string) {
  if (!isAiConfigured()) {
    await ctx.reply("Rewrites need GEMINI_API_KEY in .env.");
    return;
  }
  await ctx.replyWithChatAction("typing");
  if (target.kind === "report") {
    const report = await rewriteReport(target.ref, instruction);
    if (report) await sendReport(ctx.api, report);
    else await ctx.reply("That report no longer exists.");
  } else {
    const log = await rewriteDailyLog(target.ref, instruction);
    if (log) await sendDailyLog(ctx.api, target.ref, log);
    else await ctx.reply("That daily log no longer exists.");
  }
}

export function createBot() {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_USER_ID } = env.telegram();
  const bot = new Bot(TELEGRAM_BOT_TOKEN);

  // Only the owner, only in a private chat. Everyone else is ignored silently.
  bot.use(async (ctx, next) => {
    if (ctx.from?.id !== TELEGRAM_ALLOWED_USER_ID || ctx.chat?.type !== "private") return;
    await next();
  });

  bot.command(["start", "help"], (ctx) => ctx.reply(HELP));

  bot.command("today", async (ctx) => {
    const { timezone } = await getSettings();
    const entries = await listEntriesForDate(todayLogDate(timezone));
    if (entries.length === 0) {
      await ctx.reply("Nothing logged today yet.");
      return;
    }
    await sendToOwner(
      ctx.api,
      `Today so far (${entries.length}):\n\n${entriesList(entries, timezone)}`,
    );
  });

  bot.command("todos", async (ctx) => {
    const [items, { timezone }] = await Promise.all([listOpenActionItems(), getSettings()]);
    if (!items.length) {
      await ctx.reply("No open action items. 🎉");
      return;
    }
    const { text, keyboard } = actionItemsMessage(
      items,
      `Open action items (${items.length}):`,
      timezone,
      todayLogDate(timezone),
      STILL_RELEVANT_AFTER,
    );
    await sendToOwner(ctx.api, text, { reply_markup: keyboard });
  });

  bot.command("undo", async (ctx) => {
    const latest = await getLatestEntry();
    if (!latest) {
      await ctx.reply("There's nothing to undo.");
      return;
    }
    await deleteEntry(latest.id);
    await ctx.reply(`Removed: "${preview(latest.rawText)}"`);
  });

  // Action item buttons: ✓ Done · 💤 1 week · ✕ Drop.
  bot.callbackQuery(/^(done|snz|drop):/, async (ctx) => {
    const data = ctx.callbackQuery.data;
    const [action, rawId] = [
      data.slice(0, data.indexOf(":") + 1),
      data.slice(data.indexOf(":") + 1),
    ];
    const id = z.uuid().safeParse(rawId);
    const run =
      action === ACTION_CALLBACK.done
        ? markActionItemDone
        : action === ACTION_CALLBACK.snooze
          ? snoozeActionItem
          : dropActionItem;
    const item = id.success ? await run(id.data) : null;
    const done =
      action === ACTION_CALLBACK.done
        ? "Marked done ✓"
        : action === ACTION_CALLBACK.snooze
          ? "Snoozed for a week 💤"
          : "Dropped ✕";
    await ctx.answerCallbackQuery({ text: item ? done : "Already handled" });

    // Remove that item's row of buttons.
    const markup = ctx.callbackQuery.message?.reply_markup;
    if (markup) {
      const rows = markup.inline_keyboard.filter(
        (row) => !row.some((b) => "callback_data" in b && b.callback_data?.endsWith(rawId)),
      );
      await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: rows } }).catch(() => {});
    }
  });

  // Rewrite buttons under reports and daily logs.
  bot.callbackQuery(new RegExp(`^${STYLE_CALLBACK_PREFIX}`), async (ctx) => {
    const preset = ctx.callbackQuery.data.slice(STYLE_CALLBACK_PREFIX.length);
    const messageId = ctx.callbackQuery.message?.message_id;
    const target = messageId ? await findMessage(messageId) : null;
    if (!target || !isStylePreset(preset)) {
      await ctx.answerCallbackQuery({ text: "I can't find that report anymore." });
      return;
    }
    await ctx.answerCallbackQuery({ text: "Rewriting…" });
    await rewriteFromTelegram(ctx, target, presetInstruction(preset));
  });

  bot.on("message:text", async (ctx) => {
    const { text, message_id: messageId, date, reply_to_message: replyTo } = ctx.message;

    if (text.startsWith("/")) {
      await ctx.reply("Unknown command. Send /help to see what I can do.");
      return;
    }

    // A reply to a report or daily log is an instruction to rewrite it.
    const replyTarget =
      replyTo && !EDIT_RE.test(text) ? await findMessage(replyTo.message_id) : null;
    if (replyTarget) {
      await rewriteFromTelegram(ctx, replyTarget, text);
      return;
    }

    if (DONE_RE.test(text.trim())) {
      await finishDay(ctx);
      return;
    }

    const { timezone } = await getSettings();
    const today = toLogDate(new Date(date * 1000), timezone);
    const skip = parseSkipCommand(text, today);
    if (skip?.type === "back") {
      const removed = await clearSkipDaysFrom(today);
      await ctx.reply(
        removed ? "Welcome back! Reminders are on again." : "You weren't marked as off.",
      );
      return;
    }
    if (skip?.type === "off") {
      await addSkipDays(skip.dates, "Telegram");
      await ctx.reply(
        `Got it. No reminders or standups on ${formatDates(skip.dates)}. Send "back" to undo.`,
      );
      return;
    }

    if (EDIT_RE.test(text)) {
      const newText = text.replace(EDIT_RE, "");
      const target = replyTo
        ? await getEntryByTelegramMessageId(replyTo.message_id)
        : await getLatestEntry();
      if (!target) {
        await ctx.reply(
          replyTo ? "That message isn't a saved note." : "There's no note to edit yet.",
        );
        return;
      }
      await updateEntryText(target.id, newText);
      await acknowledge(ctx, "✍", "Updated.");
      return;
    }

    await createEntry({
      text,
      source: "telegram",
      at: new Date(date * 1000),
      telegramMessageId: messageId,
    });
    await acknowledge(ctx, "👍", "Saved.");
  });

  // Editing a message in Telegram updates the note it created.
  bot.on("edited_message:text", async (ctx) => {
    const { text, message_id: messageId } = ctx.editedMessage;
    const entry = await getEntryByTelegramMessageId(messageId);
    if (!entry || text.startsWith("/") || EDIT_RE.test(text)) return;
    await updateEntryText(entry.id, text);
    await acknowledge(ctx, "✍", "Updated.");
  });

  bot.on("message:voice", (ctx) => ctx.reply("Voice notes aren't supported. Please send text."));
  bot.on("message", (ctx) => ctx.reply("I can only save text messages."));

  bot.catch(async ({ ctx, error }) => {
    console.error(`[bot] ${describeError(error)}`);
    const message =
      error instanceof ZodError
        ? (error.issues[0]?.message ?? "That message couldn't be saved.")
        : error instanceof AiError
          ? error.message
          : "Something went wrong. Please try again.";
    await ctx.reply(message).catch(() => {});
  });

  return bot;
}

export async function startBot() {
  const bot = createBot();
  await bot.api.setMyCommands(COMMANDS).catch((error: unknown) => {
    console.warn(`[bot] could not set commands: ${describeError(error)}`);
  });

  // Long polling: no public webhook endpoint.
  void bot.start({
    allowed_updates: ["message", "edited_message", "callback_query"],
    onStart: (info) => console.log(`[bot] @${info.username} is listening`),
  });
  return bot;
}
