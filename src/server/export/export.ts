import "server-only";

import { asc } from "drizzle-orm";

import { getDb } from "@/db/client";
import { actionItems, dailyLogs, entries, reports } from "@/db/schema";
import { formatLogDate, formatTime, toLogDate, type LogDate } from "@/lib/dates";
import { createZip, type ZipFile } from "@/server/export/zip";
import { reportTitle } from "@/server/services/reports";
import { getSettings } from "@/server/services/settings";

// "Export everything": one Markdown file per day (notes + daily log), one per
// report, and the action items. Readable without the app, so it doubles as a backup.

const KIND_PREFIX: Record<string, string> = {
  meeting: "mtg: ",
  todo: "todo: ",
  win: "win: ",
  note: "",
};

export async function buildExport(now = new Date()) {
  const db = getDb();
  const { timezone } = await getSettings();
  const [allEntries, logs, allReports, items] = await Promise.all([
    db.select().from(entries).orderBy(asc(entries.createdAt)),
    db.select().from(dailyLogs).orderBy(asc(dailyLogs.logDate)),
    db.select().from(reports).orderBy(asc(reports.periodStart)),
    db.select().from(actionItems).orderBy(asc(actionItems.createdAt)),
  ]);

  const days = new Map<LogDate, string[]>();
  for (const e of allEntries) {
    let line = `- ${formatTime(e.createdAt, timezone)} · ${KIND_PREFIX[e.kind] ?? ""}${e.rawText.replace(/\n/g, "\n  ")}${e.editedAt ? " _(edited)_" : ""}`;
    if (e.sourceClient)
      line += `\n  Source: ${e.sourceClient}${e.sourceUrl ? ` — ${e.sourceUrl}` : ""}`;
    if (e.polishedText) line += `\n  Approved version:\n  ${e.polishedText.replace(/\n/g, "\n  ")}`;
    days.set(e.logDate, [...(days.get(e.logDate) ?? []), line]);
  }
  const logByDay = new Map(logs.map((l) => [l.logDate, l]));
  const allDays = [...new Set([...days.keys(), ...logByDay.keys()])].sort();

  const files: ZipFile[] = allDays.map((day) => {
    const log = logByDay.get(day);
    const parts = [
      `# ${formatLogDate(day, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}`,
    ];
    if (days.has(day)) parts.push(`## Notes\n\n${days.get(day)!.join("\n")}`);
    // Nest the log's own "## Done"-style headings under this section.
    if (log)
      parts.push(`## Daily log (${log.status})\n\n${log.contentMd.replace(/^## /gm, "### ")}`);
    return {
      path: `worklog/days/${day.slice(0, 4)}/${day}.md`,
      content: `${parts.join("\n\n")}\n`,
    };
  });

  for (const r of allReports) {
    files.push({
      path: `worklog/reports/${r.type}/${r.periodStart}.md`,
      content: `# ${reportTitle(r)}\n\n${r.contentMd}\n`,
    });
  }

  const status = (i: (typeof items)[number]) => (i.doneAt ? "x" : " ");
  const itemLine = (i: (typeof items)[number]) =>
    `- [${status(i)}] ${i.text}${i.dueDate ? ` (due ${i.dueDate})` : ""}${i.droppedAt ? " _(dropped)_" : ""} — from ${toLogDate(i.createdAt, timezone)}`;
  files.push({
    path: "worklog/action-items.md",
    content: `# Action items\n\n${items.map(itemLine).join("\n") || "_None._"}\n`,
  });
  files.push({
    path: "worklog/README.md",
    content: `# Worklog export\n\nExported ${formatLogDate(toLogDate(now, timezone), { year: "numeric", month: "long", day: "numeric" })} at ${formatTime(now, timezone)} (${timezone}).\n\n- ${allDays.length} days in \`days/\`\n- ${allReports.length} reports in \`reports/\`\n- ${items.length} action items in \`action-items.md\`\n`,
  });

  return {
    filename: `worklog-export-${toLogDate(now, timezone)}.zip`,
    zip: createZip(files, now),
  };
}
