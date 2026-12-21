"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { createMcpToken, mcpTokenInputSchema, revokeMcpToken } from "@/server/services/mcp-tokens";

export async function createMcpTokenAction(raw: unknown) {
  const user = await requireUser();
  const parsed = mcpTokenInputSchema.safeParse(raw);
  if (!parsed.success)
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid connection" };
  try {
    const created = await createMcpToken(user.id, parsed.data);
    revalidatePath("/settings");
    return { ok: true as const, ...created };
  } catch {
    return { ok: false as const, error: "Could not create the connection. Try again." };
  }
}
export async function revokeMcpTokenAction(id: string) {
  const user = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false as const, error: "Invalid connection" };
  try {
    await revokeMcpToken(user.id, id);
    revalidatePath("/settings");
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "Could not revoke the connection. Try again." };
  }
}
