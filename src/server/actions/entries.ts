"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isLogDate, todayLogDate } from "@/lib/dates";
import { requireUser } from "@/server/session";
import {
  createEntry,
  deleteEntry,
  entryTextSchema,
  updateEntryText,
} from "@/server/services/entries";
import { getSettings } from "@/server/services/settings";

export type ActionResult = { ok: true } | { ok: false; error: string };

const idSchema = z.uuid();

function invalid(error: z.ZodError): ActionResult {
  return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
}

// Day pages share one layout: refresh Today and every History day.
function revalidateDays() {
  revalidatePath("/today");
  revalidatePath("/history", "layout");
}

export async function addEntryAction(text: string, logDate?: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z
    .object({ text: entryTextSchema, logDate: z.string().refine(isLogDate).optional() })
    .safeParse({ text, logDate });
  if (!parsed.success) return invalid(parsed.error);

  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  if (parsed.data.logDate && parsed.data.logDate > today) {
    return { ok: false, error: "You can't add notes to a future day" };
  }
  await createEntry({
    text: parsed.data.text,
    source: "web",
    logDate: parsed.data.logDate === today ? undefined : parsed.data.logDate,
  });
  revalidateDays();
  return { ok: true };
}

export async function editEntryAction(id: string, text: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ id: idSchema, text: entryTextSchema }).safeParse({ id, text });
  if (!parsed.success) return invalid(parsed.error);

  const entry = await updateEntryText(parsed.data.id, parsed.data.text);
  if (!entry) return { ok: false, error: "That note no longer exists" };
  revalidateDays();
  return { ok: true };
}

export async function deleteEntryAction(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return invalid(parsed.error);

  await deleteEntry(parsed.data);
  revalidateDays();
  return { ok: true };
}
