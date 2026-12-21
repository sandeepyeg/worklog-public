import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { localCredentials, loginLimits, sessions, users } from "@/db/schema";
import { env } from "@/lib/env";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/server/password";

export const loginInputSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(256),
});
export const PASSWORD_SESSION_SECONDS = 8 * 60 * 60;
const WINDOW_MINUTES = 15;

export function sessionCookieName() {
  return env.auth().AUTH_URL.startsWith("https:")
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";
}

/** Atomic, fixed-window quota. Count attempts before doing expensive password work. */
export async function takeLoginQuota(
  db: Pick<ReturnType<typeof getDb>, "insert">,
  bucket: string,
  limit: number,
) {
  const [row] = await db
    .insert(loginLimits)
    .values({ bucket, attempts: 1, windowStart: new Date() })
    .onConflictDoUpdate({
      target: loginLimits.bucket,
      set: {
        attempts: sql`case when ${loginLimits.windowStart} <= now() - interval '15 minutes' then 1 else ${loginLimits.attempts} + 1 end`,
        windowStart: sql`case when ${loginLimits.windowStart} <= now() - interval '15 minutes' then now() else ${loginLimits.windowStart} end`,
      },
      setWhere: sql`${loginLimits.windowStart} <= now() - interval '15 minutes' or ${loginLimits.attempts} < ${limit}`,
    })
    .returning({ attempts: loginLimits.attempts });
  return !!row;
}

export async function authenticatePassword(
  input: z.infer<typeof loginInputSchema>,
  clientIp: string,
  previousToken?: string,
) {
  const config = env.auth();
  const ipKey = createHmac("sha256", config.AUTH_SECRET).update(clientIp).digest("hex");
  return getDb().transaction(async (tx) => {
    // One expensive hash at a time, across all containers. Excess requests fail closed.
    const [lock] = await tx.execute<{ acquired: boolean }>(
      sql`select pg_try_advisory_xact_lock(812735091) as acquired`,
    );
    if (!lock.acquired) return null;
    // Delete old IP keys so random clients cannot cause unbounded table growth.
    await tx.delete(loginLimits).where(sql`${loginLimits.windowStart} < now() - interval '1 day'`);
    if (!(await takeLoginQuota(tx, "password:global", 20))) return null;
    if (!(await takeLoginQuota(tx, `password:ip:${ipKey}`, 5))) return null;

    const [credential] = await tx
      .select({
        userId: localCredentials.userId,
        hash: localCredentials.passwordHash,
        email: users.email,
      })
      .from(localCredentials)
      .innerJoin(users, eq(users.id, localCredentials.userId))
      .where(eq(localCredentials.username, input.username));
    const valid = await verifyPassword(input.password, credential?.hash ?? DUMMY_PASSWORD_HASH);
    if (
      !valid ||
      !credential?.email ||
      !config.ALLOWED_EMAILS.includes(credential.email.toLowerCase())
    )
      return null;

    const token = randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + PASSWORD_SESSION_SECONDS * 1000);
    // Rotate a presented session, never adopt a caller-supplied token.
    if (previousToken)
      await tx
        .delete(sessions)
        .where(
          and(eq(sessions.sessionToken, previousToken), eq(sessions.userId, credential.userId)),
        );
    await tx.insert(sessions).values({ sessionToken: token, userId: credential.userId, expires });
    return { token, expires };
  });
}

export const LOGIN_ERROR = `Sign-in failed or temporarily unavailable. Check your details, or wait ${WINDOW_MINUTES} minutes after repeated attempts.`;
