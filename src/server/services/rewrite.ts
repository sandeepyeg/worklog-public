import "server-only";

import { z } from "zod";

import type { LogDate } from "@/lib/dates";
import { sectionsToMarkdown } from "@/lib/markdown";
import { STYLE_PRESETS, type StylePreset } from "@/lib/styles";
import { generateJsonWithModel } from "@/server/ai/gemini";
import { rewritePrompt, rewriteSchema } from "@/server/ai/prompts";
import { getDailyLog, updateDailyLogContent, type DailyLog } from "@/server/services/daily-logs";
import {
  getReportById,
  REPORT_TITLES,
  updateReportContent,
  type Report,
} from "@/server/services/reports";
import { getSettings } from "@/server/services/settings";

// "Shorter", "More formal", "For my manager", or any instruction: rewrite an
// existing report or daily log in place. The raw notes are never touched.

export const instructionSchema = z.string().trim().min(2, "Say how to change it").max(300);

export function presetInstruction(preset: StylePreset) {
  return STYLE_PRESETS[preset].instruction;
}

async function rewrite(what: string, contentMd: string, instruction: string) {
  const settings = await getSettings();
  const { data: result, model } = await generateJsonWithModel({
    purpose: "rewrite",
    schema: rewriteSchema,
    ...rewritePrompt({
      what,
      contentMd,
      instruction: instructionSchema.parse(instruction),
      settings,
    }),
  });
  const markdown = sectionsToMarkdown(
    result.sections.map((s) => ({ ...s, checklist: /action items/i.test(s.title) })),
    result.intro,
  );
  return { markdown: markdown || contentMd, model };
}

export async function rewriteReport(id: string, instruction: string): Promise<Report | null> {
  const report = await getReportById(id);
  if (!report) return null;
  const { markdown, model } = await rewrite(
    REPORT_TITLES[report.type].toLowerCase(),
    report.contentMd,
    instruction,
  );
  return updateReportContent(id, markdown, model);
}

export async function rewriteDailyLog(
  logDate: LogDate,
  instruction: string,
): Promise<DailyLog | null> {
  const log = await getDailyLog(logDate);
  if (!log) return null;
  const { markdown } = await rewrite("daily work log", log.contentMd, instruction);
  return updateDailyLogContent(logDate, markdown);
}
