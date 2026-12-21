// Run: pnpm exec tsx --conditions=react-server --env-file=.env scripts/seed-holidays.ts
// Common employer calendar for Alberta/Canada, including commonly offered extras.
// Sources: https://www.alberta.ca/alberta-general-holidays
// https://www.canada.ca/en/public-services-procurement/services/pay-pension/pay-administration/access-update-pay-details/pay-changes-in-your-life/taking-leave/statutory-holiday-pay.html
// Optional holidays vary by employer. Existing manual days are never overwritten.
import assert from "node:assert/strict";
import { z } from "zod";
import { closeDb } from "../src/db/client";
import { isLogDate } from "../src/lib/dates";
import { addSkipDays, listSkipDays } from "../src/server/services/skip-days";

const calendar = [
  ["New Year's Day", "01-01", "01-01"],
  ["Family Day", "02-16", "02-15"],
  ["Good Friday", "04-03", "03-26"],
  ["Easter Monday", "04-06", "03-29"],
  ["Victoria Day", "05-18", "05-24"],
  ["Canada Day", "07-01", "07-01"],
  ["Civic / Heritage Day", "08-03", "08-02"],
  ["Labour Day", "09-07", "09-06"],
  ["National Day for Truth and Reconciliation", "09-30", "09-30"],
  ["Thanksgiving", "10-12", "10-11"],
  ["Remembrance Day", "11-11", "11-11"],
  ["Christmas Day", "12-25", "12-25"],
  ["Boxing Day", "12-26", "12-26"],
];
const holidays = z
  .array(z.object({ date: z.string().refine(isLogDate), reason: z.string().min(1).max(200) }))
  .parse([
    ...calendar.flatMap(([name, date2026, date2027]) => [
      { date: `2026-${date2026}`, reason: `Canada · ${name}` },
      { date: `2027-${date2027}`, reason: `Canada · ${name}` },
    ]),
    { date: "2026-12-28", reason: "Canada · Boxing Day (observed)" },
    { date: "2027-12-27", reason: "Canada · Christmas Day (observed)" },
    { date: "2027-12-28", reason: "Canada · Boxing Day (observed)" },
  ]);
async function main() {
  const before = await listSkipDays("2026-01-01", "2027-12-31");
  for (const holiday of holidays) await addSkipDays([holiday.date], holiday.reason);
  const after = await listSkipDays("2026-01-01", "2027-12-31");
  for (const existing of before)
    assert.deepEqual(
      after.find((day) => day.date === existing.date),
      existing,
    );
  for (const holiday of holidays) assert.ok(after.some((day) => day.date === holiday.date));
  console.log(
    `Holiday calendar ready: ${holidays.length} dates for 2026–2027; ${after.length - before.length} added; existing days preserved.`,
  );
}
main()
  .catch(() => {
    console.error("Holiday seed failed");
    process.exitCode = 1;
  })
  .finally(closeDb);
