// Checks that the schema files and the migrations in drizzle/ agree.
// It runs `drizzle-kit generate`: if that would make a new migration, the
// check fails, and anything it wrote is removed again so no stray files stay.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const folder = "drizzle";

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

const before = new Set(await listFiles(folder));
const contents = new Map<string, string>();
for (const file of before) contents.set(file, await readFile(file, "utf8"));

// No input: if drizzle-kit wants to ask about a rename, that's a schema change too.
const child = Bun.spawn(["bun", "x", "drizzle-kit", "generate"], {
  stdin: "ignore",
  stdout: "pipe",
  stderr: "pipe",
});
const timer = setTimeout(() => child.kill(), 60_000);
const [output, errors, exitCode] = await Promise.all([
  new Response(child.stdout).text(),
  new Response(child.stderr).text(),
  child.exited,
]);
clearTimeout(timer);

const added = (await listFiles(folder)).filter((file) => !before.has(file));
const changed: string[] = [];
for (const [file, text] of contents) {
  const now = await readFile(file, "utf8").catch(() => null);
  if (now !== text) changed.push(file);
}

for (const file of added) await rm(file);
for (const file of changed) await writeFile(file, contents.get(file)!);

if (added.length > 0 || changed.length > 0) {
  console.error("drizzle-kit would make a new migration. The schema files and drizzle/ don't agree.");
  for (const file of added) console.error(`  new: ${file} (removed again)`);
  for (const file of changed) console.error(`  changed: ${file} (put back)`);
  process.exit(1);
}

if (exitCode !== 0 || !output.includes("No schema changes")) {
  console.error("drizzle-kit generate didn't finish cleanly:");
  console.error((output + errors).trim().split("\n").slice(-10).join("\n"));
  process.exit(1);
}

console.log("Migrations are up to date: drizzle-kit generate made nothing new.");
