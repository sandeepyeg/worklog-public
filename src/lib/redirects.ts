import { z } from "zod";

export const DEFAULT_AFTER_LOGIN = "/today";

// Same-origin relative paths only: "/today" is fine; "//evil.com", "/\evil.com",
// and absolute URLs are rejected to prevent open redirects.
const callbackUrlSchema = z
  .string()
  .max(512)
  .regex(/^\/(?![/\\])[^\\]*$/);

/** A safe post-login path, falling back to the default for anything suspicious. */
export function safeCallbackUrl(value: unknown): string {
  const result = callbackUrlSchema.safeParse(value);
  return result.success && result.data !== "/login" ? result.data : DEFAULT_AFTER_LOGIN;
}
