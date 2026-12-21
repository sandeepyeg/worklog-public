"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import {
  deletePrivacyTerm,
  privacyTermInputSchema,
  upsertPrivacyTerm,
} from "@/server/services/privacy-terms";

export async function savePrivacyTermAction(
  term: string,
  replacement: string,
): Promise<ActionResult> {
  await requireUser();
  const parsed = privacyTermInputSchema.safeParse({ term, replacement });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  await upsertPrivacyTerm(parsed.data);
  revalidatePath("/settings");
  return { ok: true };
}

export async function deletePrivacyTermAction(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  await deletePrivacyTerm(parsed.data);
  revalidatePath("/settings");
  return { ok: true };
}
