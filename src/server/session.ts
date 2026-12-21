import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { isConfigured } from "@/lib/env";
import { auth, isAllowedEmail } from "@/server/auth";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
};

/**
 * The signed-in user, or null. Validates the database session and re-checks the
 * allowlist, so removing an email from ALLOWED_EMAILS locks it out immediately.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Always per-request: never let a page be prerendered with a build-time auth decision.
  await connection();
  if (!isConfigured("auth")) return null; // login page explains what is missing
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email || !isAllowedEmail(user.email)) return null;
  return { id: user.id, email: user.email, name: user.name ?? null, image: user.image ?? null };
});

/**
 * Call at the top of every protected page, server action, and route handler.
 * Redirects to the login page when there is no valid session.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
