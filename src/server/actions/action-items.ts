"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/server/actions/entries";
import { requireUser } from "@/server/session";
import {
  dropActionItem,
  markActionItemDone,
  snoozeActionItem,
} from "@/server/services/action-items";

export async function completeActionItemAction(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  await markActionItemDone(parsed.data);
  revalidatePath("/today");
  return { ok: true };
}

export async function snoozeActionItemAction(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  await snoozeActionItem(parsed.data);
  revalidatePath("/today");
  return { ok: true };
}

export async function dropActionItemAction(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  await dropActionItem(parsed.data);
  revalidatePath("/today");
  return { ok: true };
}
