"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isIP } from "node:net";
import { env } from "@/lib/env";
import { safeCallbackUrl } from "@/lib/redirects";
import {
  authenticatePassword,
  loginInputSchema,
  LOGIN_ERROR,
  PASSWORD_SESSION_SECONDS,
  sessionCookieName,
} from "@/server/password-login";

export type PasswordLoginState = { error: string | null };

export async function signInWithPassword(
  _previous: PasswordLoginState,
  form: FormData,
): Promise<PasswordLoginState> {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  const expected = new URL(env.auth().AUTH_URL).origin;
  if (origin !== expected) return { error: LOGIN_ERROR };
  const input = loginInputSchema.safeParse({
    username: form.get("username"),
    password: form.get("password"),
  });
  if (!input.success) return { error: LOGIN_ERROR };

  // Cloudflare overwrites this header; the production origin is bound to loopback only.
  // Never trust arbitrary X-Forwarded-For values supplied by a client.
  const rawIp = requestHeaders.get("cf-connecting-ip");
  const ip = rawIp && isIP(rawIp) ? rawIp : "direct-origin";
  const jar = await cookies();
  const cookieName = sessionCookieName();
  let result;
  try {
    result = await authenticatePassword(input.data, ip, jar.get(cookieName)?.value);
  } catch {
    // Do not log credentials, SQL errors, session tokens, or form contents.
    return { error: LOGIN_ERROR };
  }
  if (!result) return { error: LOGIN_ERROR };
  jar.set(cookieName, result.token, {
    httpOnly: true,
    secure: expected.startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: PASSWORD_SESSION_SECONDS,
    expires: result.expires,
  });
  redirect(safeCallbackUrl(form.get("callbackUrl")));
}
