import { expect, test } from "bun:test";
import type { Clip } from "../../domain/picking";
import { deadlineOf, LATE_GRACE_MS, SOLO_ROUND_MS, SOLO_ROUNDS, type SoloGame, type SoloProblem } from "../../domain/solo-game";
import type { ClipRepository, SoloGamePorts, SoloGameRepository } from "../ports";
import { answerSoloRound } from "./answer-solo-round";
import { currentSoloGame, soloGame } from "./current-solo-game";
import { nextSoloRound } from "./next-solo-round";
import { quitSoloGame } from "./quit-solo-game";
import { skipSoloRound } from "./skip-solo-round";
import { startSoloGame } from "./start-solo-game";

// The solo game's steps with small in-memory fakes behind the ports: no Postgres, no waiting.
// The same steps against the real database are tested in infrastructure/solo-game-repository.test.ts.
const ALICE = "alice";
const BOB = "bob";
const START = new Date("2026-12-01T10:00:00Z").getTime();

const LANGUAGES = ["Welsh", "Basque", "Zulu", "Tagalog", "Maori", "Quechua", "Icelandic", "Yoruba", "Ainu", "Sami", "Breton", "Tok Pisin"];
const CLIPS: Clip[] = LANGUAGES.map((language, id) => ({ id, filePath: `assets/${language}/1.mp3`, language }));

function fakeClips(all: Clip[] = CLIPS, languages = LANGUAGES): ClipRepository {
  return { all: async () => all, languagesWithClips: async () => languages };
}

type Stored = SoloGame & { userId: string };

// Keeps games in a Map. Each method changes things in one go, like the real one's single statements,
// and load hands out a copy, so a step only sees a change once it reads again.
function fakeGames() {
  const saved = new Map<number, Stored>();
  const own = (gameId: number, userId: string) => {
    const game = saved.get(gameId);
    return game && game.userId === userId ? game : null;
  };
  const stop = (game: Stored, at: Date) => {
    if (game.status !== "running") return 0;
    game.status = "stopped";
    for (const round of game.rounds) round.endedAt ??= at;
    return 1;
  };
  const games: SoloGameRepository = {
    load: async (gameId, userId) => {
      const game = own(gameId, userId);
      return game ? structuredClone({ id: game.id, status: game.status, rounds: game.rounds }) : null;
    },
    latestRunning: async (userId) => {
      const running = [...saved.values()].filter((game) => game.userId === userId && game.status === "running");
      return running.length === 0 ? null : Math.max(...running.map((game) => game.id));
    },
    create: async (userId) => {
      const id = saved.size + 1;
      saved.set(id, { id, userId, status: "running", rounds: [] });
      return id;
    },
    markFailed: async (gameId) => {
      const game = saved.get(gameId);
      if (game) game.status = "failed";
    },
    addRoundUnlessTaken: async (gameId, { number, clipId, options, startedAt }) => {
      const game = saved.get(gameId);
      const clip = CLIPS.find((candidate) => candidate.id === clipId);
      if (!game || !clip || game.rounds.some((round) => round.number === number)) return;
      game.rounds.push({ id: gameId * 100 + number, number, options, startedAt, endedAt: null, language: clip.language, filePath: clip.filePath, guess: null });
    },
    closeRoundOnce: async ({ gameId, roundId, endedAt, guess, finishesGame }) => {
      const game = saved.get(gameId);
      const round = game?.rounds.find((candidate) => candidate.id === roundId);
      if (!game || !round || round.endedAt) return false;
      round.endedAt = endedAt;
      if (guess) round.guess = { text: guess.text, correct: guess.correct };
      if (finishesGame && game.status === "running") game.status = "finished";
      return true;
    },
    stopAllRunning: async (userId, at) =>
      [...saved.values()].filter((game) => game.userId === userId).reduce((count, game) => count + stop(game, at), 0),
    stopIfRunning: async (gameId, userId, at) => {
      const game = own(gameId, userId);
      return game ? stop(game, at) : 0;
    },
  };
  return { games, saved };
}

// Ports with fakes, and a clock the test moves by hand.
function setUp(clips = fakeClips()) {
  const { games, saved } = fakeGames();
  const clock = { ms: 0 };
  const ports: SoloGamePorts = { games, clips, clock: () => new Date(START + clock.ms) };
  return { ports, saved, clock };
}

async function problemOf(promise: Promise<unknown>): Promise<SoloProblem | "no error"> {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return (error as { problem: SoloProblem }).problem;
  }
}

const answerOf = (saved: Map<number, Stored>, gameId: number, number: number) =>
  saved.get(gameId)!.rounds.find((round) => round.number === number)!.language;

test("a whole game: 10 different languages, and the last clip finishes it", async () => {
  const { ports, saved } = setUp();
  let state = await startSoloGame(ports, ALICE);
  for (let number = 1; number <= SOLO_ROUNDS; number++) {
    if (number > 1) state = await nextSoloRound(ports, state.id, ALICE);
    state = await answerSoloRound(ports, state.id, ALICE, number, answerOf(saved, state.id, number));
  }
  expect(state.status).toBe("finished");
  expect(state.score).toBe(SOLO_ROUNDS);
  expect(new Set(state.results!.map((result) => result.answer)).size).toBe(SOLO_ROUNDS);
  expect(await problemOf(nextSoloRound(ports, state.id, ALICE))).toBe("game-over");
});

test("a game needs 10 languages, and nothing is saved when there aren't enough", async () => {
  const { ports, saved } = setUp(fakeClips(CLIPS.slice(0, 9), LANGUAGES.slice(0, 9)));
  expect(await problemOf(startSoloGame(ports, ALICE))).toBe("not-enough-clips");
  expect(saved.size).toBe(0);
});

test("a game whose first clip can't be handed out is saved as failed", async () => {
  // The languages are there, but no clip comes back to pick from.
  const { ports, saved } = setUp(fakeClips([], LANGUAGES));
  expect(await problemOf(startSoloGame(ports, ALICE))).toBe("not-enough-clips");
  expect(saved.get(1)?.status).toBe("failed");
  expect(await currentSoloGame(ports, ALICE)).toBeNull();
});

test("starting again stops the unfinished game and closes its clip", async () => {
  const { ports, saved, clock } = setUp();
  const first = await startSoloGame(ports, ALICE);
  clock.ms = 1000;
  const second = await startSoloGame(ports, ALICE);
  expect(saved.get(first.id)).toMatchObject({ status: "stopped" });
  expect(saved.get(first.id)!.rounds[0]!.endedAt).toEqual(new Date(START + 1000));
  expect((await currentSoloGame(ports, ALICE))!.id).toBe(second.id);
});

test("when two answers for one clip arrive together, only the first counts", async () => {
  const { ports, saved } = setUp();
  const state = await startSoloGame(ports, ALICE);
  const [one, two] = state.round!.options;
  const results = await Promise.allSettled([
    answerSoloRound(ports, state.id, ALICE, 1, one!),
    answerSoloRound(ports, state.id, ALICE, 1, two!),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  expect(results[1]).toMatchObject({ reason: { problem: "already-answered" } });
  expect(saved.get(state.id)!.rounds[0]!.guess?.text).toBe(one);
});

test("a late answer is refused, and the clip ends at its deadline as wrong", async () => {
  const { ports, saved, clock } = setUp();
  const state = await startSoloGame(ports, ALICE);
  clock.ms = SOLO_ROUND_MS + LATE_GRACE_MS + 1;
  expect(await problemOf(answerSoloRound(ports, state.id, ALICE, 1, state.round!.options[0]!))).toBe("too-late");
  const round = saved.get(state.id)!.rounds[0]!;
  expect(round.endedAt!.getTime()).toBe(deadlineOf(round));
  expect(round.guess).toBeNull();
});

test("a clip left to run out is closed at its deadline when the game is next looked at, and Next carries on", async () => {
  const { ports, saved, clock } = setUp();
  const state = await startSoloGame(ports, ALICE);
  clock.ms = SOLO_ROUND_MS * 5;
  const later = await soloGame(ports, state.id, ALICE);
  expect(later.round).toMatchObject({ open: false, result: { picked: null, correct: false } });
  expect(saved.get(state.id)!.rounds[0]!.endedAt).toEqual(new Date(START + SOLO_ROUND_MS));
  const next = await nextSoloRound(ports, state.id, ALICE);
  expect(next.round).toMatchObject({ number: 2, open: true, msLeft: SOLO_ROUND_MS });
});

test("skipping ends the clip as wrong, and skipping again changes nothing", async () => {
  const { ports, saved, clock } = setUp();
  const state = await startSoloGame(ports, ALICE);
  clock.ms = 4000;
  const skipped = await skipSoloRound(ports, state.id, ALICE, 1);
  expect(skipped.round).toMatchObject({ open: false, result: { picked: null, correct: false } });
  clock.ms = 9000;
  await skipSoloRound(ports, state.id, ALICE, 1);
  expect(saved.get(state.id)!.rounds[0]!.endedAt).toEqual(new Date(START + 4000));
});

test("another player's game is not found, and quitting it changes nothing", async () => {
  const { ports, saved } = setUp();
  const state = await startSoloGame(ports, ALICE);
  expect(await problemOf(quitSoloGame(ports, state.id, BOB))).toBe("not-found");
  expect(await problemOf(answerSoloRound(ports, state.id, BOB, 1, state.round!.options[0]!))).toBe("not-found");
  expect(saved.get(state.id)!.status).toBe("running");
  expect(await quitSoloGame(ports, state.id, ALICE)).toBeNull();
  expect(saved.get(state.id)!.status).toBe("stopped");
});
