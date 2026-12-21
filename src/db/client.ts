import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";

import * as schema from "./schema";

function createDb() {
  const client = postgres(env.core().DATABASE_URL, { max: 5 });
  return { client, db: drizzle(client, { schema }) };
}

type DbState = ReturnType<typeof createDb>;

// In development, keep one pool across hot reloads (module re-evaluation).
const globalForDb = globalThis as unknown as { worklogDb?: DbState };
let cached: DbState | undefined = globalForDb.worklogDb;

/** The Drizzle client. Created on first use, so builds don't need DATABASE_URL. */
export function getDb() {
  if (!cached) {
    cached = createDb();
    if (env.core().NODE_ENV !== "production") globalForDb.worklogDb = cached;
  }
  return cached.db;
}

/** Close the pool (for scripts and graceful worker shutdown). */
export async function closeDb() {
  const current = cached;
  cached = undefined;
  globalForDb.worklogDb = undefined;
  await current?.client.end({ timeout: 5 });
}

export type Db = ReturnType<typeof getDb>;
