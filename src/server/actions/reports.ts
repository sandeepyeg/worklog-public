"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isLogDate, todayLogDate } from "@/lib/dates";
import { AiError } from "@/server/ai/gemini";
import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import {
  generateMonthly,
  generateReview,
  generateStandup,
  generateWeekly,
  NothingToReportError,
} from "@/server/services/reports";
import { getSettings } from "@/server/services/settings";

type ReportActionResult = { ok: true; reportId: string } | Extract<ActionResult, { ok: false }>;

const typeSchema = z.enum(["standup", "weekly", "monthly"]);

/** Generate (or regenerate) today's standup, this week's summary, or this month's wins. */
export async function generateReportAction(type: string): Promise<ReportActionResult> {
  await requireUser();
  const parsed = typeSchema.safeParse(type);
  if (!parsed.success) return { ok: false, error: "Unknown report type" };

  const today = todayLogDate((await getSettings()).timezone);
  let report;
  try {
    report =
      parsed.data === "standup"
        ? await generateStandup(today)
        : parsed.data === "weekly"
          ? await generateWeekly(today)
          : await generateMonthly(today);
  } catch (error) {
    if (error instanceof AiError || error instanceof NothingToReportError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
  revalidatePath("/reports");
  revalidatePath("/", "layout"); // daily logs may have been written along the way
  return { ok: true, reportId: report.id };
}

const reviewRangeSchema = z
  .object({
    from: z.string().refine(isLogDate, "Pick a start date"),
    to: z.string().refine(isLogDate, "Pick an end date"),
  })
  .refine((r) => r.from <= r.to, "The start date must be before the end date");

/** A performance review draft for any period (e.g. a quarter). */
export async function generateReviewAction(from: string, to: string): Promise<ReportActionResult> {
  await requireUser();
  const parsed = reviewRangeSchema.safeParse({ from, to });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid dates" };

  let report;
  try {
    report = await generateReview(parsed.data.from, parsed.data.to);
  } catch (error) {
    if (error instanceof AiError || error instanceof NothingToReportError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
  revalidatePath("/reports");
  return { ok: true, reportId: report.id };
}
