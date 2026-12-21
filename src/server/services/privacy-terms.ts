import "server-only";

import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { privacyTerms } from "@/db/schema";

export const privacyTermInputSchema = z.object({
  term: z.string().trim().min(1, "Enter a word to hide").max(200),
  replacement: z.string().trim().min(1, "Enter a replacement").max(200),
});

export type PrivacyTermRow = { id: string; term: string; replacement: string };

export async function listPrivacyTerms(): Promise<PrivacyTermRow[]> {
  return getDb()
    .select({ id: privacyTerms.id, term: privacyTerms.term, replacement: privacyTerms.replacement })
    .from(privacyTerms)
    .orderBy(asc(privacyTerms.term));
}

/** Adds a term, or updates its replacement if the term (any case) already exists. */
export async function upsertPrivacyTerm(input: z.input<typeof privacyTermInputSchema>) {
  const { term, replacement } = privacyTermInputSchema.parse(input);
  const db = getDb();
  const existing = (await listPrivacyTerms()).find(
    (t) => t.term.toLowerCase() === term.toLowerCase(),
  );
  if (existing) {
    await db
      .update(privacyTerms)
      .set({ term, replacement })
      .where(eq(privacyTerms.id, existing.id));
  } else {
    await db.insert(privacyTerms).values({ term, replacement });
  }
}

export async function deletePrivacyTerm(id: string) {
  await getDb().delete(privacyTerms).where(eq(privacyTerms.id, id));
}
