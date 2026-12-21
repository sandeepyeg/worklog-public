"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isLogDate } from "@/lib/dates";
import { AiError } from "@/server/ai/gemini";
import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import {
  approveDailyLog,
  dailyLogContentSchema,
  generateDailyLog,
  NoEntriesError,
  updateDailyLogContent,
} from "@/server/services/daily-logs";

const logDateSchema = z.string().refine(isLogDate, "Invalid date");

function revalidateDay(logDate: string) {
  revalidatePath("/today");
  revalidatePath(`/history/${logDate}`);
  revalidatePath("/reports");
}

export async function generateDailyLogAction(logDate: string): Promise<ActionResult> {
  await requireUser();
  const parsed = logDateSchema.safeParse(logDate);
  if (!parsed.success) return { ok: false, error: "Invalid date" };

  try {
    await generateDailyLog(parsed.data);
  } catch (error) {
    if (error instanceof AiError || error instanceof NoEntriesError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
  revalidateDay(parsed.data);
  return { ok: true };
}

export async function approveDailyLogAction(logDate: string): Promise<ActionResult> {
  await requireUser();
  const parsed = logDateSchema.safeParse(logDate);
  if (!parsed.success) return { ok: false, error: "Invalid date" };

  const log = await approveDailyLog(parsed.data);
  if (!log) return { ok: false, error: "There's no log to approve yet" };
  revalidateDay(parsed.data);
  return { ok: true };
}

export async function saveDailyLogAction(
  logDate: string,
  contentMd: string,
): Promise<ActionResult> {
  await requireUser();
  const parsed = z
    .object({ logDate: logDateSchema, contentMd: dailyLogContentSchema })
    .safeParse({ logDate, contentMd });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const log = await updateDailyLogContent(parsed.data.logDate, parsed.data.contentMd);
  if (!log) return { ok: false, error: "There's no log to edit yet" };
  revalidateDay(parsed.data.logDate);
  return { ok: true };
}
