import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { settings } from "@/db/schema";
import { isTimeOfDay, isValidTimeZone } from "@/lib/dates";
import { env } from "@/lib/env";

export type Settings = typeof settings.$inferSelect;

const SETTINGS_ID = 1;

/** Returns the settings row, creating it from env defaults on first use. */
export async function getSettings(): Promise<Settings> {
  const db = getDb();

  const [existing] = await db.select().from(settings).where(eq(settings.id, SETTINGS_ID));
  if (existing) return existing;

  const { APP_TIMEZONE, REMINDER_TIME, STANDUP_TIME } = env.core();
  const [created] = await db
    .insert(settings)
    .values({
      id: SETTINGS_ID,
      timezone: APP_TIMEZONE,
      reminderTime: REMINDER_TIME,
      standupTime: STANDUP_TIME,
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  // Another process created it between our select and insert.
  const [row] = await db.select().from(settings).where(eq(settings.id, SETTINGS_ID));
  return row;
}

export const settingsInputSchema = z.object({
  timezone: z.string().trim().refine(isValidTimeZone, "Unknown time zone"),
  reminderTime: z.string().refine(isTimeOfDay, "Use HH:MM"),
  standupTime: z.string().refine(isTimeOfDay, "Use HH:MM"),
  weeklyReportDay: z.coerce.number().int().min(0).max(6),
  weeklyReportTime: z.string().refine(isTimeOfDay, "Use HH:MM"),
  monthlyReportTime: z.string().refine(isTimeOfDay, "Use HH:MM"),
  skipWeekends: z.boolean(),
  writingStyle: z.string().trim().min(1, "Describe a writing style").max(2000),
  outputLanguage: z.string().trim().min(1, "Enter a language").max(50),
});

export type SettingsInput = z.infer<typeof settingsInputSchema>;

export async function updateSettings(input: SettingsInput): Promise<Settings> {
  const values = settingsInputSchema.parse(input);
  await getSettings(); // make sure the row exists
  const [row] = await getDb()
    .update(settings)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(settings.id, SETTINGS_ID))
    .returning();
  return row;
}
