// Checks who may import whom, following "The dependency rules" in docs/architecture/07-feature-layers.md:
// - platform/ never imports features/.
// - A feature reaches another feature only through that feature's index.ts.
// - Inside a feature there are four layers, and each may only look inwards:
//   - domain/ is plain TypeScript: it imports nothing outside domain/, not even a package.
//   - application/ imports domain/ and its own files (the ports are here), and platform/logs. No packages.
//   - infrastructure/ imports application/, domain/, platform/db and platform/logs. It's the only
//     layer with SQL, and it never imports presentation/, discord.js or @discordjs/voice.
//   - presentation/ imports application/, domain/ and the platform, but never infrastructure/,
//     platform/db or drizzle: index.ts hands it the adapters. Inside it, discord/ and web/ don't
//     import each other.
//   - The files at the top of a feature, index.ts and the tests that use the whole feature, may use
//     every layer. A layer never imports its own index.ts: index.ts imports the layers.
// - main.ts is the only file that plugs features in, and only through each feature's index.ts.
//   Nothing imports main.ts: it is where the bot starts.
import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// The only files allowed at the top of src/.
const TOP_LEVEL = new Set(["main.ts", "imports.test.ts"]);

const LAYERS = ["domain", "application", "infrastructure", "presentation"];

const SRC = import.meta.dir;

// Where a file sits: in the platform (and which part of it), in a feature (which layer, and for
// presentation/ which side, discord or web), or elsewhere. A file at the top of a feature has the layer "top".
type Place =
  | { area: "platform"; part: string }
  | { area: "feature"; name: string; layer: string; side: string }
  | { area: "other" };

function placeOf(path: string): Place {
  const parts = path.split("/");
  if (parts[0] === "platform") return { area: "platform", part: parts.length > 2 ? parts[1]! : "" };
  if (parts[0] === "features" && parts.length > 2) {
    const layer = parts.length > 3 ? parts[2]! : "top";
    return { area: "feature", name: parts[1]!, layer, side: layer === "presentation" && parts.length > 4 ? parts[3]! : "" };
  }
  return { area: "other" };
}

const isPackage = (target: string, name: string) => target === name || target.startsWith(`${name}/`);
const DISCORD_PACKAGES = ["discord.js", "@discordjs/voice"];

// A package import: a name like "drizzle-orm", not a path inside src/.
function brokenPackageRule(from: Place, target: string): string | null {
  // The test runner is fine anywhere: tests sit next to the code they test.
  if (target === "bun:test" || from.area !== "feature") return null;
  if (from.layer === "domain") return "a feature's domain/ uses no packages: it's plain TypeScript";
  if (from.layer === "application") return "a feature's application/ uses no packages: they belong in infrastructure/ or presentation/";
  if (from.layer === "infrastructure" && DISCORD_PACKAGES.some((name) => isPackage(target, name))) {
    return "a feature's infrastructure/ never imports discord.js or @discordjs/voice";
  }
  if (from.layer === "presentation" && isPackage(target, "drizzle-orm")) return "a feature's presentation/ never imports drizzle: SQL stays in infrastructure/";
  return null;
}

// Inside one feature: which layer may import which.
function brokenLayerRule(from: { layer: string; side: string }, to: { layer: string; side: string }): string | null {
  if (from.layer === "top") return null;
  if (to.layer === "top") return "a layer never imports its own index.ts: index.ts imports the layers";
  if (from.layer === "domain" && to.layer !== "domain") return `a feature's domain/ never imports its ${to.layer}/`;
  if (from.layer === "application" && to.layer !== "domain" && to.layer !== "application") {
    return `a feature's application/ never imports its ${to.layer}/: it talks to the ports in application/ports.ts`;
  }
  if (from.layer === "infrastructure" && to.layer === "presentation") return "a feature's infrastructure/ never imports its presentation/";
  if (from.layer === "presentation" && to.layer === "infrastructure") {
    return "a feature's presentation/ never imports its infrastructure/: index.ts hands it the adapters";
  }
  if (from.layer === "presentation" && to.layer === "presentation" && from.side !== to.side && from.side && to.side) {
    return `a feature's presentation/${from.side}/ never imports its presentation/${to.side}/`;
  }
  return null;
}

// What each layer may use from the platform.
function brokenPlatformRule(layer: string, part: string): string | null {
  // part is "" for the files at the platform's top, like platform/feature.ts.
  const where = part ? `platform/${part}` : "the platform's top files";
  if (layer === "domain") return "a feature's domain/ never imports the platform";
  if (layer === "application" && part !== "logs") return `a feature's application/ never imports ${where}`;
  if (layer === "infrastructure" && part !== "db" && part !== "logs") return `a feature's infrastructure/ never imports ${where}`;
  if (layer === "presentation" && part === "db") return "a feature's presentation/ never imports platform/db: SQL stays in infrastructure/";
  return null;
}

// A target is either a package name or a path inside src/, like "platform/db/index.ts".
// Returns why the import breaks a rule, or null when it's fine.
function brokenRule(file: string, target: string, isPath: boolean): string | null {
  const from = placeOf(file);

  if (isPath && target === "main.ts") return "nothing imports main.ts: it is where the bot starts";
  if (!isPath) return brokenPackageRule(from, target);

  const to = placeOf(target);

  if (from.area === "platform" && to.area === "feature") return "platform/ never imports features/";

  if (from.area === "feature") {
    if (to.area === "feature" && to.name !== from.name) {
      if (target !== `features/${to.name}/index.ts`) return "a feature reaches another feature only through its index.ts";
      if (from.layer === "domain" || from.layer === "application") return `a feature's ${from.layer}/ never imports another feature`;
      return null;
    }
    if (to.area === "feature") return brokenLayerRule(from, to);
    if (to.area === "platform") return brokenPlatformRule(from.layer, to.part);
  }

  if (from.area === "other" && to.area === "feature") {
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

// Turns "../db" in src/platform/web/server.ts into "platform/db/index.ts", the way the bundler finds it.
function resolveInSrc(file: string, specifier: string) {
  const base = resolve(SRC, dirname(file), specifier);
  const candidates = [base, `${base}.ts`, join(base, "index.ts")];
  const hit = candidates.find((path) => statSync(path, { throwIfNoEntry: false })?.isFile()) ?? base;
  return relative(SRC, hit);
}

const files = [...new Bun.Glob("**/*.ts").scanSync(SRC)].sort();

describe("import rules", () => {
  test("every file is in platform/, features/, or one of the few at the top", () => {
    const strays = files.filter((file) => !file.startsWith("platform/") && !file.startsWith("features/") && !TOP_LEVEL.has(file));
    expect(strays).toEqual([]);
  });

  test("every file in a feature is in one of its four layers, or is index.ts or a test at its top", () => {
    const strays = files.filter((file) => {
      const place = placeOf(file);
      if (place.area !== "feature") return false;
      if (place.layer === "top") return !file.endsWith("/index.ts") && !file.endsWith(".test.ts");
      return !LAYERS.includes(place.layer);
    });
    expect(strays).toEqual([]);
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

  const game = "features/language-game";

  test("the rules catch bad imports", () => {
    const cases: [string, string, boolean][] = [
      ["platform/web/server.ts", "features/ping/index.ts", true],
      // Another feature, but not through its index.ts.
      ["features/ping/index.ts", `${game}/domain/picking.ts`, true],
      ["features/ping/index.ts", `${game}/presentation/web/controllers/play.ts`, true],
      // domain/ is plain TypeScript.
      [`${game}/domain/solo-game.ts`, `${game}/application/ports.ts`, true],
      [`${game}/domain/solo-game.ts`, `${game}/infrastructure/schema.ts`, true],
      [`${game}/domain/solo-game.ts`, "platform/logs/logs.ts", true],
      [`${game}/domain/solo-game.ts`, "drizzle-orm", false],
      [`${game}/domain/solo-game.ts`, "node:fs", false],
      [`${game}/domain/solo-game.ts`, "features/ping/index.ts", true],
      // application/ talks to ports, never to the adapters or the outside.
      [`${game}/application/discord-game.ts`, `${game}/infrastructure/discord-game-repository.ts`, true],
      [`${game}/application/discord-game.ts`, `${game}/presentation/discord/views/game-messages.ts`, true],
      [`${game}/application/discord-game.ts`, "platform/db/index.ts", true],
      [`${game}/application/discord-game.ts`, "platform/voice/owner.ts", true],
      [`${game}/application/discord-game.ts`, "platform/feature.ts", true],
      [`${game}/application/discord-game.ts`, "discord.js", false],
      [`${game}/application/discord-game.ts`, "drizzle-orm", false],
      [`${game}/application/discord-game.ts`, "features/ping/index.ts", true],
      // infrastructure/ never reaches up into presentation/ or Discord.
      [`${game}/infrastructure/schema.ts`, `${game}/presentation/web/controllers/play.ts`, true],
      [`${game}/infrastructure/schema.ts`, "platform/web/respond.ts", true],
      [`${game}/infrastructure/schema.ts`, "platform/voice/voice.ts", true],
      [`${game}/infrastructure/schema.ts`, "discord.js", false],
      [`${game}/infrastructure/schema.ts`, "@discordjs/voice", false],
      // presentation/ never reaches the adapters or SQL itself.
      [`${game}/presentation/web/controllers/play.ts`, `${game}/infrastructure/solo-game-repository.ts`, true],
      [`${game}/presentation/web/controllers/play.ts`, "platform/db/index.ts", true],
      [`${game}/presentation/web/controllers/play.ts`, "drizzle-orm", false],
      [`${game}/presentation/discord/controllers/guesses.ts`, `${game}/presentation/web/controllers/clips.ts`, true],
      [`${game}/presentation/web/controllers/clips.ts`, `${game}/presentation/discord/views/easy-round.ts`, true],
      // A layer never imports its own index.ts.
      [`${game}/presentation/web/controllers/play.ts`, `${game}/index.ts`, true],
      ["main.ts", `${game}/application/discord-game.ts`, true],
      ["platform/db/index.ts", "main.ts", true],
    ];
    for (const [file, target, isPath] of cases) expect([file, target, brokenRule(file, target, isPath)]).not.toEqual([file, target, null]);
  });

  test("the rules allow good imports", () => {
    const cases: [string, string, boolean][] = [
      [`${game}/domain/solo-game.ts`, `${game}/domain/picking.ts`, true],
      [`${game}/domain/solo-game.test.ts`, "bun:test", false],
      [`${game}/application/solo-game/start-solo-game.ts`, `${game}/domain/solo-game.ts`, true],
      [`${game}/application/solo-game/start-solo-game.ts`, `${game}/application/ports.ts`, true],
      [`${game}/application/discord-game.ts`, "platform/logs/logs.ts", true],
      [`${game}/infrastructure/solo-game-repository.ts`, `${game}/application/ports.ts`, true],
      [`${game}/infrastructure/solo-game-repository.ts`, `${game}/domain/solo-game.ts`, true],
      [`${game}/infrastructure/solo-game-repository.ts`, "platform/db/index.ts", true],
      [`${game}/infrastructure/solo-game-repository.ts`, "platform/logs/logs.ts", true],
      [`${game}/infrastructure/solo-game-repository.ts`, "drizzle-orm", false],
      [`${game}/infrastructure/clip-files.ts`, "node:fs/promises", false],
      [`${game}/presentation/web/controllers/play.ts`, `${game}/application/solo-game/start-solo-game.ts`, true],
      [`${game}/presentation/web/controllers/play.ts`, `${game}/domain/solo-game.ts`, true],
      [`${game}/presentation/web/controllers/play.ts`, "platform/web/respond.ts", true],
      [`${game}/presentation/web/controllers/play.ts`, "zod", false],
      [`${game}/presentation/discord/controllers/guesses.ts`, `${game}/presentation/discord/views/game-messages.ts`, true],
      [`${game}/presentation/discord/controllers/guesses.ts`, "discord.js", false],
      [`${game}/presentation/discord/controllers/game-command.ts`, "platform/voice/owner.ts", true],
      // The top of a feature wires the layers together, and its tests use them all.
      [`${game}/index.ts`, `${game}/infrastructure/clip-repository.ts`, true],
      [`${game}/index.ts`, `${game}/presentation/web/controllers/clips.ts`, true],
      [`${game}/play.test.ts`, `${game}/infrastructure/schema.ts`, true],
      [`${game}/play.test.ts`, "platform/db/index.ts", true],
      // Another feature, through its index.ts.
      ["features/ping/index.ts", `${game}/index.ts`, true],
      [`${game}/presentation/web/controllers/play.ts`, "features/ping/index.ts", true],
      ["main.ts", "features/ping/index.ts", true],
      ["main.ts", "platform/db/index.ts", true],
    ];
    for (const [file, target, isPath] of cases) expect([file, target, brokenRule(file, target, isPath)]).toEqual([file, target, null]);
  });
});
