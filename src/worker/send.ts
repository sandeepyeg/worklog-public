import "server-only";

import type { Api } from "grammy";

import type { LogDate } from "@/lib/dates";
import type { DailyLog } from "@/server/services/daily-logs";
import { reportTitle, type Report } from "@/server/services/reports";
import { rememberMessages } from "@/server/services/telegram-messages";
import {
  dailyLogMessage,
  reportMessage,
  REWRITE_HINT,
  sendToOwner,
  styleKeyboard,
} from "@/worker/messages";

/** Send a report with rewrite buttons, and remember the message for replies. */
export async function sendReport(api: Api, report: Report) {
  const ids = await sendToOwner(
    api,
    `${reportMessage(reportTitle(report), report.contentMd)}\n\n${REWRITE_HINT}`,
    {
      reply_markup: styleKeyboard(),
    },
  );
  await rememberMessages(ids, { kind: "report", ref: report.id });
}

export async function sendDailyLog(api: Api, logDate: LogDate, log: Pick<DailyLog, "contentMd">) {
  const ids = await sendToOwner(
    api,
    `${dailyLogMessage(logDate, log.contentMd)}\n${REWRITE_HINT}`,
    {
      reply_markup: styleKeyboard(),
    },
  );
  await rememberMessages(ids, { kind: "daily_log", ref: logDate });
}
