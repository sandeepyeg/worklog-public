// Run: pnpm exec tsx scripts/test-showcase-seed-guard.ts
// Deterministic checks that the showcase seed refuses anything but its
// explicitly enabled disposable demo database.
import assert from "node:assert/strict";
import {
  assertShowcaseSeedTarget,
  SHOWCASE_DEMO_DATABASE,
  SHOWCASE_SEED_FLAG,
} from "./showcase-seed-guard";

const validUrl = `postgres://worklog_showcase:pw@127.0.0.1:55433/${SHOWCASE_DEMO_DATABASE}`;

assert.equal(
  assertShowcaseSeedTarget({ flag: "1", databaseUrl: validUrl }),
  SHOWCASE_DEMO_DATABASE,
);

const refusals: { name: string; flag?: string; databaseUrl?: string; match: RegExp }[] = [
  { name: "missing flag", databaseUrl: validUrl, match: new RegExp(SHOWCASE_SEED_FLAG) },
  {
    name: "wrong flag",
    flag: "yes",
    databaseUrl: validUrl,
    match: new RegExp(SHOWCASE_SEED_FLAG),
  },
  {
    name: "production journal database",
    flag: "1",
    databaseUrl: "postgres://worklog_app:pw@127.0.0.1:5432/worklog",
    match: /is not "worklog_showcase_demo"/,
  },
  {
    name: "other local database",
    flag: "1",
    databaseUrl: "postgres://worklog_showcase:pw@localhost:55433/worklog",
    match: /is not "worklog_showcase_demo"/,
  },
  {
    name: "remote host",
    flag: "1",
    databaseUrl: `postgres://worklog_showcase:pw@db.example.invalid:5432/${SHOWCASE_DEMO_DATABASE}`,
    match: /not loopback/,
  },
  {
    name: "missing DATABASE_URL",
    flag: "1",
    match: /DATABASE_URL is not set/,
  },
  {
    name: "non-postgres URL",
    flag: "1",
    databaseUrl: `mysql://worklog_showcase:pw@127.0.0.1/${SHOWCASE_DEMO_DATABASE}`,
    match: /must be a PostgreSQL URL/,
  },
];

for (const testCase of refusals) {
  assert.throws(
    () => assertShowcaseSeedTarget({ flag: testCase.flag, databaseUrl: testCase.databaseUrl }),
    testCase.match,
    testCase.name,
  );
  console.log(`ok - refuses ${testCase.name}`);
}

console.log(`Showcase seed guard tests passed (${refusals.length + 1} checks).`);
