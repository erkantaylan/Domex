// Checks who may import whom, following "The import rules" in docs/architecture/06-platform-features.md:
// - platform/ never imports features/.
// - A feature never imports another feature.
// - A feature's models/ never imports discord.js, @discordjs/voice, its own discord/ or web/,
//   or platform/discord, platform/voice and platform/web.
// - Inside a feature, discord/ and web/ don't import each other.
// - main.ts is the only file that plugs features in, and only through each feature's index.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// Files still in the old flat layout. They may import anything while the move is under way.
// Every step of the move should make this list shorter, until it's gone.
const LEGACY = new Set([
  "admin.test.ts",
  "admin-tokens.test.ts",
  "admin.ts",
  "auth.test.ts",
  "auth.ts",
  "chat-page.ts",
  "clips.test.ts",
  "clips.ts",
  "dashboard-page.ts",
  "db/index.ts",
  "db/schema.ts",
  "easy-buttons.ts",
  "easy-mode.test.ts",
  "game.test.ts",
  "game.ts",
  "history.ts",
  "index.ts",
  "logs.ts",
  "settings.ts",
  "testing-page.test.ts",
  "voice.ts",
]);

// Files allowed at the top of src/ besides the legacy ones.
const TOP_LEVEL = new Set(["main.ts", "index.ts", "imports.test.ts"]);

const SRC = import.meta.dir;

// Where a file sits: in the platform, in a feature (and which part of it), or elsewhere.
type Place =
  | { area: "platform"; part: string }
  | { area: "feature"; name: string; part: string }
  | { area: "other" };

function placeOf(path: string): Place {
  const parts = path.split("/");
  if (parts[0] === "platform") return { area: "platform", part: parts.length > 2 ? parts[1]! : "" };
  if (parts[0] === "features" && parts.length > 1) {
    return { area: "feature", name: parts[1]!, part: parts.length > 3 ? parts[2]! : "" };
  }
  return { area: "other" };
}

const DISCORD_PACKAGES = ["discord.js", "@discordjs/voice"];
const isPackage = (target: string, name: string) => target === name || target.startsWith(`${name}/`);

// A target is either a package name or a path inside src/, like "platform/db/index.ts".
// Returns why the import breaks a rule, or null when it's fine.
function brokenRule(file: string, target: string, isPath: boolean): string | null {
  const from = placeOf(file);

  if (isPath && target === "main.ts" && file !== "index.ts") return "only index.ts may import main.ts";

  if (from.area === "feature" && from.part === "models") {
    if (!isPath && DISCORD_PACKAGES.some((name) => isPackage(target, name))) {
      return "a feature's models/ never imports discord.js or @discordjs/voice";
    }
  }
  if (!isPath) return null;

  const to = placeOf(target);

  if (from.area === "platform" && to.area === "feature") return "platform/ never imports features/";

  if (from.area === "feature") {
    if (to.area === "feature" && to.name !== from.name) return "a feature never imports another feature";
    if (from.part === "models") {
      if (to.area === "feature" && (to.part === "discord" || to.part === "web")) {
        return "a feature's models/ never imports its own discord/ or web/";
      }
      if (to.area === "platform" && ["discord", "voice", "web"].includes(to.part)) {
        return `a feature's models/ never imports platform/${to.part}`;
      }
    }
    if (to.area === "feature" && to.name === from.name) {
      if (from.part === "discord" && to.part === "web") return "a feature's discord/ never imports its web/";
      if (from.part === "web" && to.part === "discord") return "a feature's web/ never imports its discord/";
    }
  }

  if (from.area === "other" && to.area === "feature" && !LEGACY.has(file)) {
    if (file !== "main.ts") return "only main.ts plugs in features";
    if (target !== `features/${to.name}/index.ts`) return "main.ts plugs in a feature only through its index.ts";
  }

  return null;
}

// Every import specifier in a file, type-only imports included.
function specifiersOf(code: string) {
  const found = new Set<string>();
  const patterns = [
    /^\s*(?:import|export)\b[^;'"()=]*?\bfrom\s*["']([^"']+)["']/gm,
    /^\s*import\s*["']([^"']+)["']/gm,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) for (const match of code.matchAll(pattern)) found.add(match[1]!);
  return found;
}

// Turns "./db" in src/admin.ts into "db/index.ts", the way the bundler finds it.
function resolveInSrc(file: string, specifier: string) {
  const base = resolve(SRC, dirname(file), specifier);
  const candidates = [base, `${base}.ts`, join(base, "index.ts")];
  const hit = candidates.find((path) => statSync(path, { throwIfNoEntry: false })?.isFile()) ?? base;
  return relative(SRC, hit);
}

const files = [...new Bun.Glob("**/*.ts").scanSync(SRC)].sort();

describe("import rules", () => {
  test("every file is in platform/, features/, or the legacy list", () => {
    const strays = files.filter(
      (file) => !file.startsWith("platform/") && !file.startsWith("features/") && !TOP_LEVEL.has(file) && !LEGACY.has(file),
    );
    expect(strays).toEqual([]);
  });

  test("the legacy list names only files that still exist", () => {
    expect([...LEGACY].filter((file) => !files.includes(file))).toEqual([]);
  });

  test("the import reader finds every import Bun finds", () => {
    const transpiler = new Bun.Transpiler({ loader: "ts" });
    const missed: string[] = [];
    for (const file of files) {
      const code = readFileSync(join(SRC, file), "utf8");
      const ours = specifiersOf(code);
      for (const { path } of transpiler.scanImports(code)) if (!ours.has(path)) missed.push(`${file}: ${path}`);
    }
    expect(missed).toEqual([]);
  });

  test("no file breaks a rule", () => {
    const broken: string[] = [];
    for (const file of files) {
      for (const specifier of specifiersOf(readFileSync(join(SRC, file), "utf8"))) {
        const isPath = specifier.startsWith(".");
        const target = isPath ? resolveInSrc(file, specifier) : specifier;
        const rule = brokenRule(file, target, isPath);
        if (rule) broken.push(`${file} imports "${specifier}": ${rule}`);
      }
    }
    expect(broken).toEqual([]);
  });

  test("the rules catch bad imports", () => {
    const cases: [string, string, boolean][] = [
      ["platform/web/server.ts", "features/ping/index.ts", true],
      ["features/ping/index.ts", "features/language-game/models/game.ts", true],
      ["features/language-game/models/game.ts", "discord.js", false],
      ["features/language-game/models/game.ts", "@discordjs/voice", false],
      ["features/language-game/models/game.ts", "features/language-game/discord/views/easy-round.ts", true],
      ["features/language-game/models/game.ts", "platform/voice/voice.ts", true],
      ["features/language-game/discord/controllers/guesses.ts", "features/language-game/web/controllers/clips.ts", true],
      ["features/language-game/web/controllers/clips.ts", "features/language-game/discord/views/easy-round.ts", true],
      ["main.ts", "features/language-game/models/game.ts", true],
      ["platform/db/index.ts", "main.ts", true],
    ];
    for (const [file, target, isPath] of cases) expect(brokenRule(file, target, isPath)).not.toBeNull();
  });

  test("the rules allow good imports", () => {
    const cases: [string, string, boolean][] = [
      ["features/language-game/models/game.ts", "platform/db/index.ts", true],
      ["features/language-game/models/game.ts", "platform/logs/logs.ts", true],
      ["features/language-game/models/game.ts", "drizzle-orm", false],
      ["features/language-game/discord/controllers/guesses.ts", "features/language-game/models/game.ts", true],
      ["features/language-game/discord/controllers/guesses.ts", "discord.js", false],
      ["features/language-game/index.ts", "features/language-game/web/controllers/clips.ts", true],
      ["main.ts", "features/ping/index.ts", true],
      ["main.ts", "platform/db/index.ts", true],
      ["index.ts", "main.ts", true],
    ];
    for (const [file, target, isPath] of cases) expect(brokenRule(file, target, isPath)).toBeNull();
  });
});
