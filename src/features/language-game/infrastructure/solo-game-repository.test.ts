import { afterAll, beforeAll, expect, test } from "bun:test";
import { and, asc, eq, inArray, like } from "drizzle-orm";
import { db, runMigrations } from "../../../platform/db";
import type { Clock, SoloGamePorts } from "../application/ports";
import { getHistory as history } from "../application/history";
import { answerSoloRound as answer } from "../application/solo-game/answer-solo-round";
import { currentSoloGame as current, soloGame as look } from "../application/solo-game/current-solo-game";
import { nextSoloRound as next } from "../application/solo-game/next-solo-round";
import { quitSoloGame as quit } from "../application/solo-game/quit-solo-game";
import { skipSoloRound as skip } from "../application/solo-game/skip-solo-round";
import { soloClipPath as clipPath } from "../application/solo-game/solo-clip-path";
import { startSoloGame as begin } from "../application/solo-game/start-solo-game";
import { LATE_GRACE_MS, SOLO_ROUND_MS, SOLO_ROUNDS, type SoloProblem } from "../domain/solo-game";
import { clipRepository } from "./clip-repository";
import { discordGameRepository } from "./discord-game-repository";
import { historyRepository } from "./history-repository";
import { clips, games, guesses, languages, rounds } from "./schema";
import { soloGameRepository } from "./solo-game-repository";

// The web solo game against the real database, using the clips already imported (it needs 10 languages):
// the game's steps from application/ with the Postgres repositories behind them, the way index.ts wires them.
// Time comes from a clock the test moves by hand, so timeouts need no real waiting.

// The steps, with the real repositories and the test's clock. Each takes the clock last, so the tests read as before.
const on = (clock: Clock): SoloGamePorts => ({ games: soloGameRepository, clips: clipRepository, clock });
const realClock: Clock = () => new Date();
const startSoloGame = (userId: string, clock = realClock) => begin(on(clock), userId);
const currentSoloGame = (userId: string, clock = realClock) => current(on(clock), userId);
const soloGame = (gameId: number, userId: string, clock = realClock) => look(on(clock), gameId, userId);
const answerSoloRound = (gameId: number, userId: string, number: number, option: string, clock = realClock) =>
  answer(on(clock), gameId, userId, number, option);
const skipSoloRound = (gameId: number, userId: string, number: number, clock = realClock) => skip(on(clock), gameId, userId, number);
const nextSoloRound = (gameId: number, userId: string, clock = realClock) => next(on(clock), gameId, userId);
const quitSoloGame = (gameId: number, userId: string, clock = realClock) => quit(on(clock), gameId, userId);
const soloClipPath = (gameId: number, userId: string, number: number) => clipPath(on(realClock), gameId, userId, number);
const getHistory = (userId: string) => history(historyRepository, userId);
// What the game's onStart does after a restart.
const closeLeftoverGames = () => discordGameRepository.failLeftoverGames();
const USER = "test-solo-user-alice";
const OTHER = "test-solo-user-bob";
const start = Date.now();
const at = (ms: number): Clock => () => new Date(start + ms);

beforeAll(async () => {
  await runMigrations();
});

afterAll(async () => {
  await db.delete(games).where(like(games.startedBy, "test-solo-%"));
});

// The right answer of a round, read straight from the database: the game itself never tells it early.
async function rightAnswer(gameId: number, number: number) {
  const [row] = await db
    .select({ language: languages.name })
    .from(rounds)
    .innerJoin(clips, eq(rounds.clipId, clips.id))
    .innerJoin(languages, eq(clips.languageId, languages.id))
    .where(and(eq(rounds.gameId, gameId), eq(rounds.number, number)));
  return row!.language;
}

async function guessRows(gameId: number) {
  return db
    .select({ text: guesses.text, correct: guesses.correct, userId: guesses.userId })
    .from(guesses)
    .innerJoin(rounds, eq(guesses.roundId, rounds.id))
    .where(eq(rounds.gameId, gameId))
    .orderBy(asc(rounds.number));
}

async function refused(promise: Promise<unknown>): Promise<SoloProblem | "no error"> {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return (error as { problem: SoloProblem }).problem;
  }
}

test("a new game is saved as a web game and hands out the first clip, without its answer", async () => {
  const state = await startSoloGame(USER, at(0));
  expect(state).toMatchObject({ status: "running", totalRounds: SOLO_ROUNDS, score: 0, results: null });
  expect(state.round).toMatchObject({ number: 1, open: true, msLeft: SOLO_ROUND_MS, result: null });
  expect(state.round!.options).toHaveLength(5);
  expect(JSON.stringify(state)).not.toContain("filePath");

  const [row] = await db.select().from(games).where(eq(games.id, state.id));
  expect(row).toMatchObject({ playedOn: "web", difficulty: "easy", startedBy: USER, guildId: null, channelId: null });
});

test("a whole game: 10 languages, 5 buttons with the right one, guesses saved, a score and results", async () => {
  let state = await startSoloGame(USER, at(100_000));
  const id = state.id;
  const answers: string[] = [];
  const picked: string[] = [];

  for (let number = 1; number <= SOLO_ROUNDS; number++) {
    const clock = at(number * 100_000);
    if (number > 1) state = await nextSoloRound(id, USER, clock);
    const round = state.round!;
    expect(round.number).toBe(number);
    expect(round.open).toBe(true);
    expect(new Set(round.options).size).toBe(5);

    const answer = await rightAnswer(id, number);
    answers.push(answer);
    expect(round.options).toContain(answer);
    expect(round.options.filter((option) => option !== answer)).toHaveLength(4);

    // Right on odd clips, wrong on even ones, and clip 10 runs out of time.
    if (number === SOLO_ROUNDS) {
      state = await skipSoloRound(id, USER, number, at(number * 100_000 + SOLO_ROUND_MS));
      picked.push("");
      expect(state.round!.result).toEqual({ answer, picked: null, correct: false });
      continue;
    }
    const pick = number % 2 === 1 ? answer : round.options.find((option) => option !== answer)!;
    picked.push(pick);
    state = await answerSoloRound(id, USER, number, pick, clock);
    expect(state.round).toMatchObject({ open: false, msLeft: 0, result: { answer, picked: pick, correct: pick === answer } });
    if (number < SOLO_ROUNDS) expect(state.results).toBeNull();
  }

  expect(new Set(answers).size).toBe(SOLO_ROUNDS);
  expect(state.status).toBe("finished");
  expect(state.score).toBe(5);
  expect(state.results).toHaveLength(SOLO_ROUNDS);
  expect(state.results![0]).toEqual({ number: 1, answer: answers[0]!, picked: answers[0]!, correct: true });
  expect(state.results![1]).toMatchObject({ number: 2, answer: answers[1]!, correct: false });
  expect(state.results![9]).toEqual({ number: 10, answer: answers[9]!, picked: null, correct: false });

  const saved = await guessRows(id);
  expect(saved).toHaveLength(9);
  expect(saved.map((row) => row.text)).toEqual(picked.slice(0, 9));
  expect(saved.every((row) => row.userId === USER)).toBe(true);
  expect(await refused(nextSoloRound(id, USER, at(2_000_000)))).toBe("game-over");
  expect(await currentSoloGame(USER, at(2_000_000))).toBeNull();

  // It shows under "My games": the clip that ran out of time shows as not guessed.
  const listed = (await getHistory(USER)).find((game) => game.rounds.length === SOLO_ROUNDS && game.status === "finished");
  expect(listed).toBeDefined();
  expect(listed!.correctRounds).toBe(5);
  expect(listed!.rounds.map((round) => round.language)).toEqual(answers);
  expect(listed!.rounds[9]).toEqual({ number: 10, language: answers[9]!, guessed: false, correct: false, guesses: [] });
});

test("one guess per clip, only for the current clip, and only one of its buttons", async () => {
  const state = await startSoloGame(USER, at(0));
  const options = state.round!.options;
  expect(await refused(answerSoloRound(state.id, USER, 1, "Not A Real Language", at(1000)))).toBe("not-an-option");
  expect(await refused(answerSoloRound(state.id, USER, 2, options[0]!, at(1000)))).toBe("not-current");
  expect(await refused(nextSoloRound(state.id, USER, at(1000)))).toBe("round-open");
  expect(await guessRows(state.id)).toEqual([]);

  await answerSoloRound(state.id, USER, 1, options[0]!, at(2000));
  expect(await refused(answerSoloRound(state.id, USER, 1, options[1]!, at(3000)))).toBe("already-answered");
  expect(await guessRows(state.id)).toHaveLength(1);
});

test("time runs on the server: a late answer is refused and the clip counts as wrong", async () => {
  const state = await startSoloGame(USER, at(0));
  const option = state.round!.options[0]!;

  // A reload part way through gets the same clip with the time that's really left.
  const resumed = await currentSoloGame(USER, at(12_000));
  expect(resumed!.id).toBe(state.id);
  expect(resumed!.round).toMatchObject({ number: 1, open: true, msLeft: SOLO_ROUND_MS - 12_000, options: state.round!.options });

  expect(await refused(answerSoloRound(state.id, USER, 1, option, at(SOLO_ROUND_MS + LATE_GRACE_MS + 1)))).toBe("too-late");
  expect(await guessRows(state.id)).toEqual([]);
  const after = await soloGame(state.id, USER, at(SOLO_ROUND_MS + 5000));
  expect(after.round).toMatchObject({ open: false, result: { picked: null, correct: false } });
  expect(after.round!.result!.answer).toBe(await rightAnswer(state.id, 1));
});

test("an answer just after the 30 seconds still counts, within the grace for the network", async () => {
  const state = await startSoloGame(USER, at(0));
  const after = await answerSoloRound(state.id, USER, 1, state.round!.options[0]!, at(SOLO_ROUND_MS + LATE_GRACE_MS - 1));
  expect(after.round!.result!.picked).toBe(state.round!.options[0]!);
});

test("a clip left to run out is closed the next time the game is looked at", async () => {
  const state = await startSoloGame(USER, at(0));
  const later = await currentSoloGame(USER, at(SOLO_ROUND_MS + LATE_GRACE_MS + 10_000));
  expect(later!.round).toMatchObject({ number: 1, open: false, msLeft: 0, result: { picked: null, correct: false } });
  const [round] = await db.select().from(rounds).where(eq(rounds.gameId, state.id));
  expect(round!.endedAt!.getTime()).toBe(start + SOLO_ROUND_MS);

  // Next also works straight after the time ran out, without looking first.
  const fresh = await startSoloGame(USER, at(0));
  const next = await nextSoloRound(fresh.id, USER, at(SOLO_ROUND_MS + LATE_GRACE_MS + 1));
  expect(next.round).toMatchObject({ number: 2, open: true, msLeft: SOLO_ROUND_MS });
});

test("starting a new game stops the unfinished one", async () => {
  const first = await startSoloGame(USER, at(0));
  const second = await startSoloGame(USER, at(1000));
  expect((await soloGame(first.id, USER, at(2000))).status).toBe("stopped");
  expect((await currentSoloGame(USER, at(2000)))!.id).toBe(second.id);
  const [round] = await db.select().from(rounds).where(eq(rounds.gameId, first.id));
  expect(round!.endedAt).not.toBeNull();
  expect(await refused(answerSoloRound(first.id, USER, 1, first.round!.options[0]!, at(2000)))).toBe("game-over");
});

test("quitting stops the game and closes its clip, and only the player's own game", async () => {
  const state = await startSoloGame(USER, at(0));
  expect(await refused(quitSoloGame(state.id, OTHER, at(1000)))).toBe("not-found");
  expect((await currentSoloGame(USER, at(1000)))!.id).toBe(state.id);

  await quitSoloGame(state.id, USER, at(1000));
  expect(await currentSoloGame(USER, at(2000))).toBeNull();
  expect((await soloGame(state.id, USER, at(2000))).status).toBe("stopped");
  const [round] = await db.select().from(rounds).where(eq(rounds.gameId, state.id));
  expect(round!.endedAt).not.toBeNull();
  expect(await refused(nextSoloRound(state.id, USER, at(2000)))).toBe("game-over");
  // Quitting again changes nothing.
  await quitSoloGame(state.id, USER, at(3000));
});

test("another player's game can't be seen, played or listened to", async () => {
  const state = await startSoloGame(USER, at(0));
  expect(await refused(soloGame(state.id, OTHER, at(0)))).toBe("not-found");
  expect(await refused(answerSoloRound(state.id, OTHER, 1, state.round!.options[0]!, at(0)))).toBe("not-found");
  expect(await refused(skipSoloRound(state.id, OTHER, 1, at(0)))).toBe("not-found");
  expect(await refused(nextSoloRound(state.id, OTHER, at(0)))).toBe("not-found");
  expect(await refused(soloClipPath(state.id, OTHER, 1))).toBe("not-found");
  expect(await currentSoloGame(OTHER, at(0))).toBeNull();
  // The owner gets the current clip, but never one that hasn't been handed out yet.
  expect(await soloClipPath(state.id, USER, 1)).toBeString();
  expect(await refused(soloClipPath(state.id, USER, 2))).toBe("not-found");
});

test("a restart closes leftover Discord games but leaves web games running", async () => {
  const web = await startSoloGame(USER, at(0));
  const [discord] = await db
    .insert(games)
    .values({ guildId: "test-solo-guild", channelId: "test-solo-channel", startedBy: "test-solo-discord" })
    .returning({ id: games.id });
  await closeLeftoverGames();
  const rows = await db
    .select({ id: games.id, status: games.status })
    .from(games)
    .where(inArray(games.id, [web.id, discord!.id]));
  expect(Object.fromEntries(rows.map((row) => [row.id, row.status]))).toEqual({ [web.id]: "running", [discord!.id]: "failed" });
  expect((await currentSoloGame(USER, at(1000)))!.id).toBe(web.id);
});
