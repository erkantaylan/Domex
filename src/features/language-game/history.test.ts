import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { answer } from "../../platform/web/server";
import { db, runMigrations } from "../../platform/db";
import { sessions } from "../../platform/db/schema";
import { clips, games, guesses, languages, rounds } from "./infrastructure/schema";
import { historyRepository } from "./infrastructure/history-repository";
import { historyRoutes } from "./presentation/web/controllers/history";

// A player's own games, behind the platform's player login, which is tested in platform/web/auth.test.ts.
// Real database. Games reuse existing clips: a made-up clip in the table
// could be picked by a real game running on the bot at the same moment.
const ORIGIN = "https://test.invalid";
const ALICE = "test-auth-user-alice";
const BOB = "test-auth-user-bob";
const NEW_USER = "test-auth-user-new";
const GUILD = "test-auth-guild";

let known: { clipId: number; filePath: string; language: string }[] = [];
const hash = (id: string) => createHash("sha256").update(id).digest("hex");

function get(path: string, cookie?: string) {
  return new Request(ORIGIN + path, { headers: cookie ? { cookie } : {} });
}

// Calls the route the way the server does, with its who check.
function request(req: Request) {
  return answer(historyRoutes(historyRepository), req);
}

async function addSession(sessionId: string, userId: string, expiresAt: Date) {
  await db.insert(sessions).values({ idHash: hash(sessionId), userId, displayName: "Test Player", expiresAt });
}

async function addGame(status: "running" | "finished" | "stopped", startedAt: Date) {
  const [game] = await db.insert(games).values({ guildId: GUILD, channelId: "test-channel", startedBy: BOB, status, startedAt }).returning();
  return game!.id;
}

async function addRound(gameId: number, number: number, clipId: number) {
  const [round] = await db.insert(rounds).values({ gameId, number, clipId }).returning();
  return round!.id;
}

async function addGuess(roundId: number, userId: string, text: string, correct: boolean) {
  await db.insert(guesses).values({ roundId, userId, text, correct });
}

beforeAll(async () => {
  await runMigrations();
  const rows = await db
    .select({ clipId: clips.id, filePath: clips.filePath, language: languages.name })
    .from(clips)
    .innerJoin(languages, eq(clips.languageId, languages.id));
  known = [...new Map(rows.map((row) => [row.language, row])).values()];
  if (known.length < 4) throw new Error("These tests need clips in at least 4 languages.");
});

afterAll(async () => {
  await db.delete(games).where(eq(games.guildId, GUILD));
  await db.delete(sessions).where(like(sessions.userId, "test-auth-user-%"));
});

test.each(["/api/history"])("%s answers 401 for no, unknown or expired sessions", async (path) => {
  await addSession("test-expired-session", ALICE, new Date(Date.now() - 1000));
  expect((await request(get(path))).status).toBe(401);
  expect((await request(get(path, "lj_session=test-unknown-session"))).status).toBe(401);
  expect((await request(get(path, "lj_session=test-expired-session"))).status).toBe(401);
  await db.delete(sessions).where(eq(sessions.idHash, hash("test-expired-session")));
});

test("history shows only your games and guesses, and nothing from running games", async () => {
  const [older, newer, other] = known;
  // A language whose name isn't part of the other three, so finding it can only mean a leak.
  const spoiler = known.slice(3).find((clip) => ![older, newer, other].some((shown) => shown!.language.includes(clip.language)));
  await addSession("test-alice-session", ALICE, new Date(Date.now() + 60_000));

  // Alice played two rounds of three; Bob played too.
  const finished = await addGame("finished", new Date("2026-01-01T10:00:00Z"));
  const round1 = await addRound(finished, 1, older!.clipId);
  const round2 = await addRound(finished, 2, newer!.clipId);
  await addRound(finished, 3, other!.clipId);
  await addGuess(round1, ALICE, "test wrong answer", false);
  await addGuess(round1, ALICE, "test right answer", true);
  await addGuess(round1, BOB, "test bob guess", false);
  await addGuess(round2, ALICE, "test second wrong", false);

  // Newer game, stopped.
  const stopped = await addGame("stopped", new Date("2026-02-01T10:00:00Z"));
  await addGuess(await addRound(stopped, 1, newer!.clipId), ALICE, "test stopped guess", false);

  // Alice is in this running game, and its language must stay hidden.
  const running = await addGame("running", new Date("2026-03-01T10:00:00Z"));
  await addGuess(await addRound(running, 1, spoiler!.clipId), ALICE, "test running guess", false);

  // Only Bob played this one.
  const bobs = await addGame("finished", new Date("2026-02-15T10:00:00Z"));
  await addGuess(await addRound(bobs, 1, older!.clipId), BOB, "test bob only guess", true);

  // Asking for Bob in the address changes nothing.
  const response = await request(get(`/api/history?userId=${BOB}&user_id=${BOB}`, "lj_session=test-alice-session"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const text = await response.clone().text();
  const { games: listed } = (await response.json()) as { games: any[] };

  expect(listed.map((game) => game.status)).toEqual(["stopped", "finished"]);
  expect(listed[0].date).toBe("2026-02-01T10:00:00.000Z");

  const game = listed[1];
  expect(game.correctRounds).toBe(1);
  expect(game.rounds).toEqual([
    {
      number: 1,
      language: older!.language,
      guessed: true,
      correct: true,
      guesses: [
        { text: "test wrong answer", correct: false },
        { text: "test right answer", correct: true },
      ],
    },
    { number: 2, language: newer!.language, guessed: true, correct: false, guesses: [{ text: "test second wrong", correct: false }] },
    { number: 3, language: other!.language, guessed: false, correct: false, guesses: [] },
  ]);

  expect(text).not.toContain(BOB);
  expect(text).not.toContain("test bob");
  expect(text).not.toContain("test running guess");
  expect(text).not.toContain(spoiler!.language);
  for (const clip of known) expect(text).not.toContain(clip.filePath);
  expect(text).not.toContain("userId");
  expect(text).not.toContain("clipId");
});

test("once a running game ends it appears, and a player with no games gets an empty list", async () => {
  await addSession("test-bob-session", BOB, new Date(Date.now() + 60_000));
  await addSession("test-new-session", NEW_USER, new Date(Date.now() + 60_000));

  const listFor = async (session: string) => {
    const response = await request(get("/api/history", `lj_session=${session}`));
    return ((await response.json()) as { games: { status: string; rounds: { language: string }[] }[] }).games;
  };
  expect(await listFor("test-new-session")).toEqual([]);

  const game = await addGame("running", new Date("2026-04-01T10:00:00Z"));
  await addGuess(await addRound(game, 1, known[0]!.clipId), BOB, "test bob running", false);
  const before = (await listFor("test-bob-session")).length;
  await db.update(games).set({ status: "finished" }).where(inArray(games.id, [game]));
  const after = await listFor("test-bob-session");
  expect(after.length).toBe(before + 1);
  expect(after[0]!.rounds[0]!.language).toBe(known[0]!.language);
});
