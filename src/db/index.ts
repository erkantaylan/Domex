import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { databaseUrl } from "../platform/config";

export const db = drizzle(databaseUrl());

// Brings the database up to date with the files in drizzle/.
export async function runMigrations() {
  await migrate(db, { migrationsFolder: "drizzle" });
}
