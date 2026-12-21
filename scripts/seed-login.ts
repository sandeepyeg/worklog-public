// Run in the worker image after migrations. Password comes from stdin, never CLI args or source.
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { getDb, closeDb } from "@/db/client";
import { localCredentials, users, sessions } from "@/db/schema";
import { env } from "@/lib/env";
import { hashPassword, verifyPassword } from "@/server/password";

async function main() {
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (password.length < 8 || password.length > 256)
    throw new Error("Password must be 8–256 characters.");
  const db = getDb();
  const config = env.auth();
  const owners = await db.select().from(users).where(inArray(users.email, config.ALLOWED_EMAILS));
  const owner = config.ALLOWED_EMAILS.map((email) =>
    owners.find((user) => user.email?.toLowerCase() === email),
  ).find(Boolean);
  if (!owner)
    throw new Error(
      "Sign in with the owner's allowed Google account once before provisioning local login.",
    );
  const [existing] = await db
    .select()
    .from(localCredentials)
    .where(eq(localCredentials.username, "owner"));
  if (existing?.userId === owner.id && (await verifyPassword(password, existing.passwordHash))) {
    console.log("Owner login already provisioned.");
    return;
  }
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .insert(localCredentials)
      .values({ username: "owner", userId: owner.id, passwordHash })
      .onConflictDoUpdate({
        target: localCredentials.username,
        set: { userId: owner.id, passwordHash, updatedAt: new Date() },
      });
    // Password provisioning/rotation revokes existing sessions for the owner.
    await tx.delete(sessions).where(eq(sessions.userId, owner.id));
  });
  console.log("Owner login provisioned. No registration is available.");
}
main()
  .catch(() => {
    console.error(
      "Owner login provisioning failed. Check migrations, allowed owner, and password input.",
    );
    process.exitCode = 1;
  })
  .finally(closeDb);
