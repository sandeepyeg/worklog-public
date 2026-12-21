import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, closeDb } from "@/db/client";
import { users, localCredentials, loginLimits, sessions } from "@/db/schema";
import { env } from "@/lib/env";
import { hashPassword, verifyPassword, DUMMY_PASSWORD_HASH } from "@/server/password";
import { authenticatePassword, takeLoginQuota } from "@/server/password-login";
import { safeCallbackUrl } from "@/lib/redirects";

async function main() {
  if (new URL(env.core().DATABASE_URL).pathname !== "/worklog_auth_test")
    throw new Error("Disposable worklog_auth_test database required.");
  const db = getDb();
  const password = randomUUID();
  const hash = await hashPassword(password);
  assert.notEqual(hash, await hashPassword(password), "fresh salts");
  assert(await verifyPassword(password, hash));
  assert(!(await verifyPassword("incorrect", hash)));
  assert(!(await verifyPassword(password, DUMMY_PASSWORD_HASH)));
  assert(!(await verifyPassword(password, "malformed")));
  const ownerId = randomUUID();
  await db.insert(users).values({ id: ownerId, email: env.auth().ALLOWED_EMAILS[0] });
  await db
    .insert(localCredentials)
    .values({ username: "owner", userId: ownerId, passwordHash: hash });

  assert.equal(await authenticatePassword({ username: "unknown", password }, "test-client"), null);
  assert.equal(
    await authenticatePassword({ username: "owner", password: "incorrect" }, "test-client"),
    null,
  );
  const login = await authenticatePassword({ username: "owner", password }, "test-client");
  assert(login);
  assert(login.expires.getTime() > Date.now() + 7.9 * 3600000);
  const [stored] = await db.select().from(sessions).where(eq(sessions.sessionToken, login.token));
  assert.equal(stored.userId, ownerId);
  const rotated = await authenticatePassword(
    { username: "owner", password },
    "test-client",
    login.token,
  );
  assert(rotated && rotated.token !== login.token);
  assert.equal(
    (await db.select().from(sessions).where(eq(sessions.sessionToken, login.token))).length,
    0,
  );

  await db.delete(loginLimits);
  const allowed = await Promise.all(
    Array.from({ length: 12 }, () => takeLoginQuota(db, "atomic-test", 5)),
  );
  assert.equal(allowed.filter(Boolean).length, 5, "concurrent attempts must not bypass the quota");
  await db
    .update(loginLimits)
    .set({ windowStart: new Date(Date.now() - 16 * 60000) })
    .where(eq(loginLimits.bucket, "atomic-test"));
  assert(await takeLoginQuota(db, "atomic-test", 5), "expired windows reset");
  await db.delete(loginLimits);
  for (let i = 0; i < 5; i++) assert(await takeLoginQuota(db, "password:global", 20));
  await db
    .insert(loginLimits)
    .values({ bucket: "password:global", attempts: 20, windowStart: new Date() })
    .onConflictDoUpdate({ target: loginLimits.bucket, set: { attempts: 20 } });
  assert.equal(
    await authenticatePassword({ username: "owner", password }, "another-client"),
    null,
    "global quota blocks distributed attempts",
  );
  await db.delete(loginLimits);
  await db.update(users).set({ email: "disabled@example.invalid" }).where(eq(users.id, ownerId));
  assert.equal(
    await authenticatePassword({ username: "owner", password }, "test-client"),
    null,
    "allowlist is mandatory",
  );

  assert.equal(safeCallbackUrl("https://attacker.invalid"), "/today");
  assert.equal(safeCallbackUrl("//attacker.invalid"), "/today");
  assert.equal(safeCallbackUrl("/reports"), "/reports");
  await db.execute(sql`delete from "session"`);
  console.log(
    "Password hashing, owner-only access, session rotation, atomic throttling, expired windows, global quota, allowlist, and redirect checks passed.",
  );
}
main()
  .catch(() => {
    console.error("Password login integration checks failed.");
    process.exitCode = 1;
  })
  .finally(closeDb);
