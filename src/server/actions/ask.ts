"use server";

import { normalizeTag } from "@/lib/tags";
import { requireUser } from "@/server/session";
import { askLog, questionSchema, type AskResult } from "@/server/services/search";

// A server action (POST), not a ?q= URL, so questions never land in URLs,
// browser history, or proxy logs.
export async function askAction(
  question: string,
  project?: string,
): Promise<({ ok: true } & AskResult) | { ok: false; error: string }> {
  await requireUser();
  const parsed = questionSchema.safeParse(question);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const tag = project ? normalizeTag(project) : undefined;
  return { ok: true, ...(await askLog(parsed.data, tag || undefined)) };
}
