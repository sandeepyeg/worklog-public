import assert from "node:assert/strict";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { reports } from "@/db/schema";
import { addDays } from "@/lib/dates";
import { reportFiltersSchema, reportsHref } from "@/lib/report-filters";
import { listReportsPage } from "@/server/services/report-pages";

if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== "/worklog_mcp_test")
  throw new Error("A disposable worklog_mcp_test database is required.");
async function main() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.execute(sql`truncate table reports`);
  await db.insert(reports).values(
    Array.from({ length: 105 }, (_, index) => ({
      type: "standup" as const,
      periodStart: addDays("2026-12-01", -index),
      periodEnd: addDays("2026-12-01", -index),
      contentMd: "Synthetic standup",
    })),
  );
  await db.insert(reports).values({
    type: "weekly",
    periodStart: "2026-10-29",
    periodEnd: "2026-11-04",
    contentMd: "Synthetic cross-month summary",
  });
  const first = await listReportsPage({}, "2026-12-01");
  assert.equal(first.total, 106);
  assert.equal(first.totalPages, 11);
  assert.equal(first.reports.length, 10);
  assert.equal(first.counts.standup, 105);
  assert.equal(first.counts.weekly, 1);
  const second = await listReportsPage({ page: 2 }, "2026-12-01");
  assert(!second.reports.some((row) => first.reports.some((other) => other.id === row.id)));
  const last = await listReportsPage({ page: 999 }, "2026-12-01");
  assert.equal(last.page, 11);
  assert.equal(last.reports.length, 6);
  const all = [];
  for (let page = 1; page <= 11; page++)
    all.push(...(await listReportsPage({ page }, "2026-12-01")).reports);
  assert.equal(
    new Set(all.map((row) => row.id)).size,
    106,
    "all history, including beyond the old 90-report cap",
  );
  const weekly = await listReportsPage(
    { type: "weekly", period: "last-month", page: 5 },
    "2026-12-01",
  );
  assert.equal(weekly.total, 1);
  assert.equal(weekly.page, 1);
  assert.equal(weekly.reports[0].type, "weekly");
  assert.equal(weekly.counts.standup, 30);
  const month = await listReportsPage({ period: "month" }, "2026-12-01");
  assert.equal(month.total, 1);
  const empty = await listReportsPage({ type: "review", page: 100 }, "2026-12-01");
  assert.equal(empty.total, 0);
  assert.equal(empty.page, 1);
  assert.equal(empty.reports.length, 0);
  assert.deepEqual(reportFiltersSchema.parse({ type: "bad", period: "bad", page: "-2" }), {
    type: "all",
    period: "all",
    page: 1,
  });
  assert.equal(
    reportsHref({ type: "weekly", period: "last-month", page: 2 }),
    "/reports?type=weekly&period=last-month&page=2",
  );
  console.log(
    "PASS: Reports pagination, stable ordering, complete history, type/period counts, month overlaps, empty/out-of-range pages, URL state, and invalid query fallback.",
  );
}
void main()
  .catch(() => {
    console.error("Reports pagination checks failed.");
    process.exitCode = 1;
  })
  .finally(closeDb);
