import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./auth";

/** Revocable, single-owner MCP credentials. Raw bearer tokens are never stored. */
export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    access: text("access").$type<"capture" | "full">().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("mcp_tokens_user_idx").on(t.userId),
    check("mcp_tokens_name_length", sql`char_length(${t.name}) between 1 and 64`),
    check("mcp_tokens_access", sql`${t.access} in ('capture', 'full')`),
    check("mcp_tokens_hash_format", sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  ],
);
