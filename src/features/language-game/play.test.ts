// The solo game's routes through the real web server, with players logged in by a session row.
// The game's rules are tested in domain/solo-game.test.ts, its steps in application/solo-game/ and
// infrastructure/solo-game-repository.test.ts.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, like } from "drizzle-orm";
import { startWebServer } from "../../platform/web/server";
import type { BotActions } from "../../platform/bot-actions";
import { db, runMigrations } from "../../platform/db";
import { sessions } from "../../platform/db/schema";
import { languageGame } from "./index";
import { clips, games, guesses, languages, rounds } from "./infrastructure/schema";

const ALICE = "test-play-user-alice";
const BOB = "test-play-user-bob";
const hash = (id: string) => createHash("sha256").update(id).digest("hex");
// A tiny file that starts like an MP3. Only for the test: real clips are never committed.
const fakeMp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6]);

let server: ReturnType<typeof startWebServer>;
let base = "";
let folder = "";
const tempClips: number[] = [];

const aliceCookie = "lj_session=test-play-session-alice";
const bobCookie = "lj_session=test-play-session-bob";

function post(path: string, body: unknown, cookie = aliceCookie) {
  return fetch(base + path, {
    method: "POST",
    headers: { origin: base, cookie, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function get(path: string, cookie = aliceCookie, headers: Record<string, string> = {}) {
  return fetch(base + path, { headers: { cookie, ...headers } });
}

async function rightAnswer(gameId: number, number: number) {
  const [row] = await db
    .select({ language: languages.name, languageId: languages.id })
    .from(rounds)
    .innerJoin(clips, eq(rounds.clipId, clips.id))
    .innerJoin(languages, eq(clips.languageId, languages.id))
    .where(and(eq(rounds.gameId, gameId), eq(rounds.number, number)));
  return row!;
}

async function guessCount(gameId: number) {
  const rows = await db.select().from(guesses).innerJoin(rounds, eq(guesses.roundId, rounds.id)).where(eq(rounds.gameId, gameId));
  return rows.length;
}

async function startGame() {
  const response = await post("/api/play/start", {});
  expect(response.status).toBe(200);
  return ((await response.json()) as { game: any }).game;
}

beforeAll(async () => {
  await runMigrations();
  const expiresAt = new Date(Date.now() + 60 * 60_000);
  await db.insert(sessions).values([
    { idHash: hash("test-play-session-alice"), userId: ALICE, displayName: "Test Alice", expiresAt },
    { idHash: hash("test-play-session-bob"), userId: BOB, displayName: "Test Bob", expiresAt },
  ]);
  server = startWebServer(0, {} as BotActions, [languageGame]);
  base = `http://127.0.0.1:${server.port}`;
  folder = await mkdtemp(join(tmpdir(), "lj-play-test-"));
});

afterAll(async () => {
  server.stop(true);
  await db.delete(games).where(like(games.startedBy, "test-play-user-%"));
  for (const id of tempClips) await db.delete(clips).where(eq(clips.id, id));
  await db.delete(sessions).where(like(sessions.userId, "test-play-user-%"));
  await rm(folder, { recursive: true, force: true });
});

test("the page is open to anyone, but every game route needs a login", async () => {
  const page = await fetch(base + "/play");
  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toContain("text/html");

  expect((await get("/api/play/state", "")).status).toBe(401);
  expect((await get("/api/play/audio?game=1&round=1", "")).status).toBe(401);
  for (const path of ["/api/play/start", "/api/play/answer", "/api/play/skip", "/api/play/next", "/api/play/quit"]) {
    expect((await post(path, { game: 1, round: 1, option: "x" }, "")).status).toBe(401);
  }
  // Posts from another website are refused before anything else, as everywhere on the server.
  const fromElsewhere = await fetch(base + "/api/play/start", { method: "POST", headers: { origin: "https://evil.invalid", cookie: aliceCookie } });
  expect(fromElsewhere.status).toBe(403);
  expect((await get("/api/play/start")).status).toBe(405);
});

test("the answer isn't in anything the page gets before the guess, and is after it", async () => {
  const game = await startGame();
  const { language } = await rightAnswer(game.id, 1);

  const state = await get("/api/play/state");
  expect(state.headers.get("cache-control")).toBe("no-store");
  for (const body of [JSON.stringify(game), await state.text()]) {
    expect(body).not.toContain('"answer"');
    expect(body).not.toContain("filePath");
    expect(body).not.toContain("assets/");
    expect(body).not.toContain("clipId");
    // The right language is one of the 5 buttons, and nowhere else.
    expect(body.split(JSON.stringify(language)).length - 1).toBe(1);
  }
  expect(game.round).toMatchObject({ number: 1, open: true, result: null, audio: `/api/play/audio?game=${game.id}&round=1` });

  const wrong = game.round.options.find((option: string) => option !== language);
  const answered = await post("/api/play/answer", { game: game.id, round: 1, option: wrong });
  expect(answered.status).toBe(200);
  const after = ((await answered.json()) as { game: any }).game;
  expect(after.round.result).toEqual({ answer: language, picked: wrong, correct: false });

  const next = await post("/api/play/next", { game: game.id });
  expect(((await next.json()) as { game: any }).game.round).toMatchObject({ number: 2, open: true, result: null });
});

test("bad input gets a clear 4xx and saves nothing", async () => {
  const game = await startGame();
  const option = game.round.options[0];
  const cases: [unknown, number][] = [
    ["not json", 400],
    [{}, 400],
    [{ game: "1", round: 1, option }, 400],
    [{ game: game.id, round: 1.5, option }, 400],
    [{ game: game.id, round: 11, option }, 400],
    [{ game: game.id, round: 1, option: "" }, 400],
    [{ game: game.id, round: 1, option: "x".repeat(201) }, 400],
    [{ game: game.id, round: 1, option: "Not A Real Language" }, 400],
    [{ game: game.id, round: 2, option }, 409],
    [{ game: game.id + 100_000, round: 1, option }, 404],
  ];
  for (const [body, status] of cases) {
    const response = await post("/api/play/answer", body);
    expect(response.status).toBe(status);
    expect(((await response.json()) as { error: string }).error).toBeString();
  }
  expect((await post("/api/play/next", { game: game.id })).status).toBe(409);
  expect(await guessCount(game.id)).toBe(0);

  expect((await post("/api/play/answer", { game: game.id, round: 1, option })).status).toBe(200);
  const twice = await post("/api/play/answer", { game: game.id, round: 1, option: game.round.options[1] });
  expect(twice.status).toBe(409);
  expect(await guessCount(game.id)).toBe(1);
});

test("ids past Postgres's integer range are bad requests, and an answer's length counts like .length", async () => {
  const game = await startGame();
  const option = game.round.options[0];
  const notUnderstood = "That request wasn't understood.";
  const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

  const tooBig = await post("/api/play/answer", { game: 2_147_483_648, round: 1, option });
  expect(tooBig.status).toBe(400);
  expect(await errorOf(tooBig)).toBe(notUnderstood);
  for (const query of ["?game=2147483648&round=1", "?game=12345678901&round=1", "?game=1.0&round=1", "?game=+1&round=1"]) {
    expect((await get("/api/play/audio" + query)).status).toBe(400);
  }

  // Each emoji is 2 in .length: 100 of them is exactly the limit of 200, 101 is over it.
  const atLimit = await post("/api/play/answer", { game: game.id, round: 1, option: "😀".repeat(100) });
  expect(atLimit.status).toBe(400);
  expect(await errorOf(atLimit)).toBe("That answer isn't one of the buttons.");
  const overLimit = await post("/api/play/answer", { game: game.id, round: 1, option: "😀".repeat(101) });
  expect(overLimit.status).toBe(400);
  expect(await errorOf(overLimit)).toBe(notUnderstood);
  expect(await guessCount(game.id)).toBe(0);
});

test("quitting ends the game: the page gets no game back, and none after a reload", async () => {
  const game = await startGame();
  const response = await post("/api/play/quit", { game: game.id });
  expect(response.status).toBe(200);
  expect(((await response.json()) as { game: unknown }).game).toBeNull();
  expect(((await (await get("/api/play/state")).json()) as { game: unknown }).game).toBeNull();
  const [saved] = await db.select({ status: games.status }).from(games).where(eq(games.id, game.id));
  expect(saved!.status).toBe("stopped");
  expect((await fetch(base + "/play").then((page) => page.text())).includes('id="quitButton"')).toBe(true);
});

test("another player's game is a 404 for everything, and nothing is saved", async () => {
  const game = await startGame();
  const option = game.round.options[0];
  expect((await post("/api/play/answer", { game: game.id, round: 1, option }, bobCookie)).status).toBe(404);
  expect((await post("/api/play/skip", { game: game.id, round: 1 }, bobCookie)).status).toBe(404);
  expect((await post("/api/play/next", { game: game.id }, bobCookie)).status).toBe(404);
  expect((await post("/api/play/quit", { game: game.id }, bobCookie)).status).toBe(404);
  expect((await get(`/api/play/audio?game=${game.id}&round=1`, bobCookie)).status).toBe(404);
  expect(((await (await get("/api/play/state", bobCookie)).json()) as { game: unknown }).game).toBeNull();
  expect(await guessCount(game.id)).toBe(0);
});

test("the clip is sent as plain audio, with nothing about its language or file, and can be seeked", async () => {
  const game = await startGame();
  const { language, languageId } = await rightAnswer(game.id, 1);
  // Round 1 is pointed at a temporary file, so the test doesn't need the real clips.
  const filePath = join(folder, `${language} clip.mp3`);
  await Bun.write(filePath, fakeMp3);
  const [clip] = await db.insert(clips).values({ languageId, filePath }).returning({ id: clips.id });
  tempClips.push(clip!.id);
  await db.update(rounds).set({ clipId: clip!.id }).where(and(eq(rounds.gameId, game.id), eq(rounds.number, 1)));

  const response = await get(game.round.audio);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("audio/mpeg");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("accept-ranges")).toBe("bytes");
  expect(response.headers.get("content-disposition")).toBeNull();
  const headerText = JSON.stringify([...response.headers.entries()]).toLowerCase();
  for (const secret of [language.toLowerCase(), "clip.mp3", "lj-play-test", ".mp3"]) expect(headerText).not.toContain(secret);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(fakeMp3);

  // What <audio loop> asks for to seek and loop: a part of the file.
  const part = await get(game.round.audio, aliceCookie, { range: "bytes=2-5" });
  expect(part.status).toBe(206);
  expect(part.headers.get("content-range")).toBe(`bytes 2-5/${fakeMp3.length}`);
  expect(new Uint8Array(await part.arrayBuffer())).toEqual(fakeMp3.slice(2, 6));
  const open = await get(game.round.audio, aliceCookie, { range: "bytes=10-" });
  expect(open.status).toBe(206);
  expect(new Uint8Array(await open.arrayBuffer())).toEqual(fakeMp3.slice(10));
  expect((await get(game.round.audio, aliceCookie, { range: "bytes=999-" })).status).toBe(416);

  // Only clips already handed out, and only with a clean address.
  expect((await get(`/api/play/audio?game=${game.id}&round=2`)).status).toBe(404);
  for (const query of ["", "?game=abc&round=1", `?game=${game.id}`, `?game=${game.id}&round=0`, `?game=${game.id}&round=11`]) {
    expect((await get("/api/play/audio" + query)).status).toBe(400);
  }
});

test("not being logged in and having no game look different to the page", async () => {
  await db.delete(games).where(like(games.startedBy, "test-play-user-bob"));
  const none = await get("/api/play/state", bobCookie);
  expect(none.status).toBe(200);
  expect(await none.json()).toEqual({ game: null });
  const out = await get("/api/play/state", "");
  expect(out.status).toBe(401);
  expect(await out.json()).toMatchObject({ error: "Not logged in" });
});

// Playing it is checked in a browser by hand; this only checks the page still has the pieces.
test("after the answer the clip stops, and one button plays and pauses it", async () => {
  const page = await (await fetch(base + "/play")).text();
  // One button for both jobs: the autoplay fallback during a round, and Play or Pause once it's over.
  expect(page.match(/id="playClip"/g)).toHaveLength(1);
  expect(page).toContain('"Pause" : "Play the clip"');
  // The round being over stops the clip and sends it back to the start.
  expect(page).toMatch(/audio\.pause\(\);\s*audio\.currentTime = 0;/);
  // Its label follows the audio element's own events, not a flag of its own.
  expect(page).toContain('["play", "playing", "pause", "ended", "error"]');
  expect(page).toContain("audio.paused ? tryPlay() : audio.pause()");
});

test("the page logs in back to /play and has no accent edges", async () => {
  const page = await (await fetch(base + "/play")).text();
  expect(page).toContain('href="/auth/login?next=/play"');
  // The owner's rule: states are shown with a background tint, never a coloured bar on one side.
  // Bootstrap's stylesheet comes from its CDN, so all the CSS written here is the one style block.
  expect(page.split("<style>").length).toBe(2);
  const ownStyle = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  for (const banned of ["border-left", "border-right", "border-top", "border-bottom", "border-inline", "border-block", "inset", "::before", "::after"]) {
    expect(ownStyle).not.toContain(banned);
  }
  // Nor the Bootstrap utilities that draw a border on one side.
  for (const banned of ["border-start", "border-end", "border-top", "border-bottom"]) {
    expect(page).not.toContain(`class="${banned}`);
    expect(page).not.toMatch(new RegExp(`class="[^"]* ${banned}[" ]`));
  }
});
