import "server-only";

import type { Api } from "grammy";
import cron from "node-cron";

import {
  dayOfWeek,
  endOfMonth,
  formatTime,
  minutesOfDay,
  startOfWeek,
  todayLogDate,
  type LogDate,
} from "@/lib/dates";
import { isAiConfigured } from "@/server/ai/gemini";
import {
  listActionItemsToNudge,
  recordNudges,
  STILL_RELEVANT_AFTER,
} from "@/server/services/action-items";
import { listEntriesForDate } from "@/server/services/entries";
import { acquireJobRun, completeJobRun, releaseJobRun } from "@/server/services/job-runs";
import {
  generateMonthly,
  generateStandup,
  generateWeekly,
  getReport,
  NothingToReportError,
  type Report,
} from "@/server/services/reports";
import { getSettings, type Settings } from "@/server/services/settings";
import { isWorkday } from "@/server/services/skip-days";
import { describeError, EVENING_REMINDER_JOB } from "@/worker/bot";
import { actionItemsMessage, entriesList, sendToOwner } from "@/worker/messages";
import { sendReport } from "@/worker/send";

// Runs every minute. Each job decides whether it is due (in the user's time zone),
// then claims a job_runs row so it runs at most once per period, even across
// restarts. A missed job still runs if the worker starts within its grace window.

type TickContext = {
  now: Date;
  today: LogDate;
  minutes: number;
  settings: Settings;
  workday: boolean;
  api: Api | null;
};

type Job = {
  name: string;
  /** The period this run covers (e.g. the date), or null when the job isn't due now. */
  runKey: (ctx: TickContext) => string | null;
  run: (ctx: TickContext) => Promise<void>;
  needsAi?: boolean;
  needsTelegram?: boolean;
};

const GRACE_MINUTES = 3 * 60;
const REPORT_GRACE_MINUTES = 24 * 60; // any time later that day
const RETRY_AFTER_MS = 15 * 60 * 1000;

function dueAt(ctx: TickContext, time: string, grace = GRACE_MINUTES) {
  const start = minutesOfDay(time);
  return ctx.minutes >= start && ctx.minutes < start + grace;
}

async function send(ctx: TickContext, text: string) {
  if (ctx.api) await sendToOwner(ctx.api, text);
}

function generatedSinceSchedule(report: Report | null, ctx: TickContext, time: string) {
  return report &&
    todayLogDate(ctx.settings.timezone, report.generatedAt) === ctx.today &&
    minutesOfDay(formatTime(report.generatedAt, ctx.settings.timezone)) >= minutesOfDay(time)
    ? report
    : null;
}

export const jobs: Job[] = [
  {
    name: EVENING_REMINDER_JOB,
    needsTelegram: true,
    runKey: (ctx) => (ctx.workday && dueAt(ctx, ctx.settings.reminderTime) ? ctx.today : null),
    async run(ctx) {
      const entries = await listEntriesForDate(ctx.today);
      await send(
        ctx,
        entries.length
          ? `Here's today so far (${entries.length}):\n\n${entriesList(entries, ctx.settings.timezone)}\n\nAnything else? Just reply with more notes, or send "done".`
          : `Nothing logged today yet. What did you work on? Reply with a few quick notes, or send "done" to skip today.`,
      );
    },
  },
  {
    name: "morning_standup",
    needsAi: true,
    runKey: (ctx) => (ctx.workday && dueAt(ctx, ctx.settings.standupTime) ? ctx.today : null),
    async run(ctx) {
      try {
        const report =
          generatedSinceSchedule(
            await getReport("standup", ctx.today),
            ctx,
            ctx.settings.standupTime,
          ) ?? (await generateStandup(ctx.today));
        if (ctx.api) await sendReport(ctx.api, report);
      } catch (error) {
        if (!(error instanceof NothingToReportError)) throw error;
        await send(ctx, "No notes from your last workday, so there's no standup today.");
      }
    },
  },
  {
    // Runs right after the standup (same time, listed after it).
    name: "action_item_nudge",
    needsTelegram: true,
    runKey: (ctx) => (ctx.workday && dueAt(ctx, ctx.settings.standupTime) ? ctx.today : null),
    async run(ctx) {
      const items = await listActionItemsToNudge(ctx.now, ctx.today);
      if (!items.length || !ctx.api) return;
      const { text, keyboard } = actionItemsMessage(
        items,
        "Still open:",
        ctx.settings.timezone,
        ctx.today,
        STILL_RELEVANT_AFTER,
      );
      await sendToOwner(ctx.api, text, { reply_markup: keyboard });
      await recordNudges(items, ctx.now);
    },
  },
  {
    name: "weekly_report",
    needsAi: true,
    runKey: (ctx) =>
      dayOfWeek(ctx.today) === ctx.settings.weeklyReportDay &&
      dueAt(ctx, ctx.settings.weeklyReportTime, REPORT_GRACE_MINUTES)
        ? startOfWeek(ctx.today)
        : null,
    async run(ctx) {
      try {
        const report =
          generatedSinceSchedule(
            await getReport("weekly", startOfWeek(ctx.today)),
            ctx,
            ctx.settings.weeklyReportTime,
          ) ?? (await generateWeekly(ctx.today));
        if (ctx.api) await sendReport(ctx.api, report);
      } catch (error) {
        if (!(error instanceof NothingToReportError)) throw error;
      }
    },
  },
  {
    name: "monthly_report",
    needsAi: true,
    runKey: (ctx) =>
      ctx.today === endOfMonth(ctx.today) &&
      dueAt(ctx, ctx.settings.monthlyReportTime, REPORT_GRACE_MINUTES)
        ? ctx.today.slice(0, 7)
        : null,
    async run(ctx) {
      try {
        const report =
          generatedSinceSchedule(
            await getReport("monthly", `${ctx.today.slice(0, 7)}-01`),
            ctx,
            ctx.settings.monthlyReportTime,
          ) ?? (await generateMonthly(ctx.today));
        if (ctx.api) await sendReport(ctx.api, report);
      } catch (error) {
        if (!(error instanceof NothingToReportError)) throw error;
      }
    },
  },
];

const retryAfter = new Map<string, number>();
const warned = new Set<string>();

export async function tick(api: Api | null, now = new Date()) {
  const settings = await getSettings();
  const today = todayLogDate(settings.timezone, now);
  const ctx: TickContext = {
    now,
    today,
    minutes: minutesOfDay(formatTime(now, settings.timezone)),
    settings,
    workday: await isWorkday(today, settings),
    api,
  };

  for (const job of jobs) {
    const runKey = job.runKey(ctx);
    if (!runKey) continue;
    if ((retryAfter.get(job.name) ?? 0) > now.getTime()) continue;

    const missing =
      job.needsAi && !isAiConfigured()
        ? "GEMINI_API_KEY"
        : job.needsTelegram && !api
          ? "Telegram"
          : null;
    if (missing) {
      const key = `${job.name}:${runKey}`;
      if (!warned.has(key))
        console.warn(`[scheduler] ${job.name} skipped: ${missing} not configured`);
      warned.add(key);
      continue;
    }

    const leaseToken = await acquireJobRun(job.name, runKey, now);
    if (!leaseToken) continue;
    try {
      await job.run(ctx);
      await completeJobRun(job.name, runKey, leaseToken);
      console.log(`[scheduler] ${job.name} ran for ${runKey}`);
    } catch (error) {
      // Let it retry later in the grace window.
      await releaseJobRun(job.name, runKey, leaseToken).catch(() => {});
      retryAfter.set(job.name, now.getTime() + RETRY_AFTER_MS);
      console.error(`[scheduler] ${job.name} failed: ${describeError(error)}`);
    }
  }
}

export function startScheduler(api: Api | null) {
  const run = () =>
    tick(api).catch((error: unknown) =>
      console.error(`[scheduler] tick failed: ${describeError(error)}`),
    );
  const task = cron.schedule("* * * * *", run, { noOverlap: true });
  void run(); // catch up right away after a restart
  console.log("[scheduler] started");
  return task;
}
