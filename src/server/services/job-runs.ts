import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, isNull, lt } from "drizzle-orm";

import { getDb } from "@/db/client";
import { jobRuns } from "@/db/schema";

/** Permanently suppress a run (the owner said "done"), including a pending retry. */
export async function claimJobRun(job: string, runKey: string): Promise<boolean> {
  const rows = await getDb()
    .insert(jobRuns)
    .values({ job, runKey })
    .onConflictDoUpdate({
      target: [jobRuns.job, jobRuns.runKey],
      set: { completedAt: new Date(), leaseToken: randomUUID() },
      setWhere: isNull(jobRuns.completedAt),
    })
    .returning({ job: jobRuns.job });
  return rows.length > 0;
}

// Longer than a month of sequential daily-log generations, but shorter than
// the morning/evening catch-up window. Crashed workers don't hold claims forever.
export const JOB_LEASE_MS = 2 * 60 * 60 * 1000;

export async function acquireJobRun(
  job: string,
  runKey: string,
  now: Date,
): Promise<string | null> {
  const leaseToken = randomUUID();
  const rows = await getDb()
    .insert(jobRuns)
    .values({ job, runKey, createdAt: now, completedAt: null, leaseToken })
    .onConflictDoUpdate({
      target: [jobRuns.job, jobRuns.runKey],
      set: { createdAt: now, leaseToken },
      setWhere: and(
        isNull(jobRuns.completedAt),
        lt(jobRuns.createdAt, new Date(now.getTime() - JOB_LEASE_MS)),
      ),
    })
    .returning({ leaseToken: jobRuns.leaseToken });
  return rows[0]?.leaseToken ?? null;
}

export async function completeJobRun(job: string, runKey: string, leaseToken: string) {
  await getDb()
    .update(jobRuns)
    .set({ completedAt: new Date() })
    .where(
      and(eq(jobRuns.job, job), eq(jobRuns.runKey, runKey), eq(jobRuns.leaseToken, leaseToken)),
    );
}

/** Only the worker that owns this claim may release it. */
export async function releaseJobRun(job: string, runKey: string, leaseToken: string) {
  await getDb()
    .delete(jobRuns)
    .where(
      and(eq(jobRuns.job, job), eq(jobRuns.runKey, runKey), eq(jobRuns.leaseToken, leaseToken)),
    );
}

export async function hasJobRun(job: string, runKey: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ job: jobRuns.job })
    .from(jobRuns)
    .where(and(eq(jobRuns.job, job), eq(jobRuns.runKey, runKey)));
  return Boolean(row);
}
