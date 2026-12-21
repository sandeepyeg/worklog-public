"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isLogDate } from "@/lib/dates";
import { STYLE_PRESETS, type StylePreset } from "@/lib/styles";
import { AiError } from "@/server/ai/gemini";
import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import { presetInstruction, rewriteDailyLog, rewriteReport } from "@/server/services/rewrite";

const presetSchema = z.enum(Object.keys(STYLE_PRESETS) as [StylePreset, ...StylePreset[]]);

async function run(work: () => Promise<unknown>): Promise<ActionResult> {
  try {
    const result = await work();
    if (!result) return { ok: false, error: "That no longer exists" };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function rewriteReportAction(id: string, preset: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ id: z.uuid(), preset: presetSchema }).safeParse({ id, preset });
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const result = await run(() =>
    rewriteReport(parsed.data.id, presetInstruction(parsed.data.preset)),
  );
  revalidatePath("/reports");
  return result;
}

export async function rewriteDailyLogAction(
  logDate: string,
  preset: string,
): Promise<ActionResult> {
  await requireUser();
  const parsed = z
    .object({ logDate: z.string().refine(isLogDate), preset: presetSchema })
    .safeParse({ logDate, preset });
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const result = await run(() =>
    rewriteDailyLog(parsed.data.logDate, presetInstruction(parsed.data.preset)),
  );
  revalidatePath("/today");
  revalidatePath(`/history/${parsed.data.logDate}`);
  return result;
}
