// Tables that belong to the whole bot, not to one feature. Each feature keeps its own tables
// in features/<name>/infrastructure/schema.ts, and drizzle.config.ts lists them all.
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// A website login. The id itself lives only in the player's cookie: a stolen copy of this table can't log anyone in.
export const sessions = pgTable("sessions", {
  idHash: text("id_hash").primaryKey(),
  userId: text("user_id").notNull(),
  displayName: text("display_name").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// A key the admin makes on the dashboard so an agent can use the admin API.
// Only the hash is kept: the token itself is shown once, when it's made.
export const adminTokens = pgTable("admin_tokens", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
