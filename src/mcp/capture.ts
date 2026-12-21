import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { entries } from "@/db/schema";
import { isLogDate, todayLogDate } from "@/lib/dates";
import { env } from "@/lib/env";
import { ENTRY_KINDS } from "@/lib/tags";
import { createEntry, entryTextSchema } from "@/server/services/entries";
import { getSettings } from "@/server/services/settings";

export const captureSchema = z.strictObject({
  request_id: z
    .uuid()
    .describe(
      "Generate a fresh UUID per capture. Reuse it with identical arguments on retries; never reuse it for different work.",
    ),
  text: entryTextSchema.describe(
    "Concise factual summary of the work the user asked to log. Include outcomes, verification, and remaining blockers when relevant. Never include secrets or full transcripts.",
  ),
  polished_text: entryTextSchema
    .optional()
    .describe("Optional user-approved rewrite, stored separately from the original text."),
  client: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._-]*$/)
    .describe("AI tool submitting this entry, e.g. Codex or Claude Code."),
  kind: z
    .enum(ENTRY_KINDS)
    .default("note")
    .describe("Use todo only when the user asks to create a follow-up task; it creates reminders."),
  projects: z
    .array(
      z
        .string()
        .regex(/^[a-zA-Z][a-zA-Z0-9]*(?:[_-][a-zA-Z0-9]+)*$/)
        .max(50),
    )
    .max(10)
    .default([])
    .describe("Project tags without #. Use known project names; do not guess."),
  log_date: z
    .string()
    .refine(isLogDate, "Use a real YYYY-MM-DD calendar date.")
    .optional()
    .describe(
      "Only provide when the user requests a specific past day. Omit to use today in Worklog's timezone.",
    ),
  source_url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .refine((value) => {
      const url = new URL(value);
      return !url.username && !url.password;
    }, "Source URLs must not include credentials.")
    .optional()
    .describe(
      "Optional relevant PR, commit, or chat URL. Never invent one or include credentials.",
    ),
});

export class CaptureConflict extends Error {}
export class FutureCapture extends Error {}

export async function captureWork(raw: unknown) {
  const input = captureSchema.parse(raw);
  // Freeze the original request, including an omitted date. A retry after midnight
  // must find the original entry, rather than create a second day's capture.
  const payloadHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const bytes = createHash("sha256").update(`worklog:mcp:${input.request_id}`).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const db = getDb();
  const lookup = async () => {
    const [existing] = await db
      .select({ id: entries.id, logDate: entries.logDate, hash: entries.mcpPayloadHash })
      .from(entries)
      .where(eq(entries.id, id));
    if (existing && existing.hash !== payloadHash) throw new CaptureConflict();
    return existing;
  };
  const result = (entry: { id: string; logDate: string }) => ({
    entry_id: entry.id,
    log_date: entry.logDate,
    url: new URL(`/today?date=${entry.logDate}`, env.mcp().AUTH_URL).href,
  });
  // Validate the link configuration before a write, so success is unambiguous.
  env.mcp();
  const existing = await lookup();
  if (existing) return result(existing);
  const { timezone } = await getSettings();
  const today = todayLogDate(timezone);
  if (input.log_date && input.log_date > today) throw new FutureCapture();
  // A prose prefix must not silently turn a normal capture into a reminder.
  const kind = input.kind;
  const text = [
    input.text,
    ...[...new Set(input.projects.map((p) => p.toLowerCase()))].map((p) => `#${p}`),
  ].join("\n\n");
  entryTextSchema.parse(text); // Enforce the combined limit, including tags.
  await createEntry({
    id,
    text,
    parsePrefix: false,
    polishedText: input.polished_text,
    kind,
    source: "mcp",
    sourceClient: input.client,
    sourceUrl: input.source_url,
    mcpPayloadHash: payloadHash,
    logDate: input.log_date ?? today,
  });
  // Concurrent requests can race on the same UUID. createEntry handles the atomic
  // insert; verify the winner's fingerprint before acknowledging this request.
  const saved = await lookup();
  if (!saved) throw new Error("Capture missing");
  return result(saved);
}
