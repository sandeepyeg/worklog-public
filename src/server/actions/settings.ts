"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isLogDate, todayLogDate } from "@/lib/dates";
import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import {
  getSettings,
  settingsInputSchema,
  updateSettings,
  type SettingsInput,
} from "@/server/services/settings";
import { addSkipDays, removeSkipDay } from "@/server/services/skip-days";

export async function saveSettingsAction(input: SettingsInput): Promise<ActionResult> {
  await requireUser();
  const parsed = settingsInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  await updateSettings(parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

const skipDaySchema = z.object({
  date: z.string().refine(isLogDate, "Pick a date"),
  reason: z.string().trim().max(200).optional(),
});

export async function addSkipDayAction(date: string, reason?: string): Promise<ActionResult> {
  await requireUser();
  const parsed = skipDaySchema.safeParse({ date, reason });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { timezone } = await getSettings();
  if (parsed.data.date < todayLogDate(timezone))
    return { ok: false, error: "Pick today or a later day" };
  await addSkipDays([parsed.data.date], parsed.data.reason);
  revalidatePath("/settings");
  return { ok: true };
}

export async function removeSkipDayAction(date: string): Promise<ActionResult> {
  await requireUser();
  if (!isLogDate(date)) return { ok: false, error: "Invalid date" };
  await removeSkipDay(date);
  revalidatePath("/settings");
  return { ok: true };
}
