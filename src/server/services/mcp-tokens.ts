import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { mcpTokens, users } from "@/db/schema";
import { env } from "@/lib/env";
import { takeLoginQuota } from "@/server/password-login";

export const mcpTokenInputSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "Name this connection")
    .max(64)
    .regex(/^[\p{L}\p{N} ._()-]+$/u, "Use letters, numbers, spaces, or . _ ( ) -"),
  access: z.enum(["capture", "full"]),
});
export type McpTokenInput = z.infer<typeof mcpTokenInputSchema>;
const columns = {
  id: mcpTokens.id,
  name: mcpTokens.name,
  access: mcpTokens.access,
  createdAt: mcpTokens.createdAt,
  lastUsedAt: mcpTokens.lastUsedAt,
  revokedAt: mcpTokens.revokedAt,
};
export type McpConnection = Omit<typeof mcpTokens.$inferSelect, "userId" | "tokenHash">;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Called by an authenticated owner's action. Display the returned token once. */
export async function createMcpToken(userId: string, raw: unknown) {
  const input = mcpTokenInputSchema.parse(raw);
  const token = `wl_mcp_${randomBytes(32).toString("base64url")}`;
  const [connection] = await getDb()
    .insert(mcpTokens)
    .values({ userId, ...input, tokenHash: hash(token) })
    .returning(columns);
  return { token, connection };
}
export async function listMcpTokens(userId: string): Promise<McpConnection[]> {
  return getDb()
    .select(columns)
    .from(mcpTokens)
    .where(eq(mcpTokens.userId, userId))
    .orderBy(desc(mcpTokens.createdAt));
}
export async function revokeMcpToken(userId: string, id: string) {
  const [revoked] = await getDb()
    .update(mcpTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(mcpTokens.id, z.uuid().parse(id)),
        eq(mcpTokens.userId, userId),
        isNull(mcpTokens.revokedAt),
      ),
    )
    .returning({ id: mcpTokens.id });
  return !!revoked;
}
export type McpAuthentication =
  | { status: "unauthorized" }
  | { status: "limited" }
  | { status: "ok"; id: string; access: "capture" | "full" };

/** Independent API-token authentication. Browser session cookies are never accepted. */
export async function authenticateMcp(headers: Headers): Promise<McpAuthentication> {
  const match = /^Bearer (wl_mcp_[A-Za-z0-9_-]{43})$/i.exec(headers.get("authorization") ?? "");
  if (!match) return { status: "unauthorized" };
  const db = getDb();
  const [row] = await db
    .select({ id: mcpTokens.id, access: mcpTokens.access, email: users.email })
    .from(mcpTokens)
    .innerJoin(users, eq(users.id, mcpTokens.userId))
    .where(and(eq(mcpTokens.tokenHash, hash(match[1])), isNull(mcpTokens.revokedAt)));
  if (!row?.email || !env.auth().ALLOWED_EMAILS.includes(row.email.toLowerCase()))
    return { status: "unauthorized" };
  // Persistent per-token quotas survive web restarts and cannot be bypassed by
  // opening a new MCP connection. Bucket IDs contain no token material or notes.
  if (!(await takeLoginQuota(db, `mcp:${row.id}`, 300))) return { status: "limited" };
  await db.update(mcpTokens).set({ lastUsedAt: new Date() }).where(eq(mcpTokens.id, row.id));
  return { status: "ok", id: row.id, access: row.access };
}
