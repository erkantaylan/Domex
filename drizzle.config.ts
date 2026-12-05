import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  // The platform's tables, then each feature's own. All of them share the one drizzle/ folder of migrations.
  schema: ["./src/platform/db/schema.ts", "./src/features/*/infrastructure/schema.ts"],
  out: "./drizzle",
});
