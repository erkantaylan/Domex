import { and, asc, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { db } from "../../../platform/db";
import { languagesWithClips, OPTIONS_PER_ROUND, pickClips, pickOptions } from "./picking";
import { clips, games, guesses, languages, rounds } from "../infrastructure/schema";

// The solo game on the website, at /play. One player, 10 clips from 10 languages, 5 buttons per clip.
// Everything lives in the database, nothing in memory and no timers: each request reads the game,
// works out what time has done to it, and saves the change. So a reload or a restart loses nothing.

export const SOLO_ROUNDS = 10;
// Fixed for the web game. The Discord game's timings on the dashboard don't apply here.
export const SOLO_ROUND_MS = 30_000;
// An answer sent just before the end can take a moment to arrive.
export const LATE_GRACE_MS = 2_000;

// What time it is. Tests pass their own, so a timeout needs no real waiting.
export type Clock = () => Date;
const realClock: Clock = () => new Date();

// Why a request can't be done. The web controller turns each into an answer for the page.
export type SoloProblem =
  | "not-found"
  | "not-enough-clips"
  | "game-over"
  | "not-current"
  | "already-answered"
  | "not-an-option"
  | "round-open"
  | "too-late";

export class SoloGameError extends Error {
  constructor(readonly problem: SoloProblem) {
    super(problem);
  }
}

export type SoloResult = { number: number; answer: string; picked: string | null; correct: boolean };

export type SoloRound = {
  number: number;
  options: string[];
  open: boolean;
  // Time left to answer, by the server's clock. 0 once the round is over.
  msLeft: number;
  // Only once the round is over: the right answer is never sent before that.
  result: Omit<SoloResult, "number"> | null;
};

export type SoloState = {
  id: number;
  status: "running" | "finished" | "stopped" | "failed";
  totalRounds: number;
  // Right answers so far.
  score: number;
  // The latest round handed out.
  round: SoloRound | null;
  // Every round, once the game is finished.
  results: SoloResult[] | null;
};

type RoundRow = {
  id: number;
  number: number;
  options: string[] | null;
  startedAt: Date;
  endedAt: Date | null;
  language: string;
  filePath: string;
};

async function ownGame(gameId: number, userId: string) {
  const [game] = await db
    .select({ id: games.id, status: games.status })
    .from(games)
    .where(and(eq(games.id, gameId), eq(games.startedBy, userId), eq(games.playedOn, "web")));
  if (!game) throw new SoloGameError("not-found");
  return game;
}

async function roundsOf(gameId: number): Promise<RoundRow[]> {
  return db
    .select({
      id: rounds.id,
      number: rounds.number,
      options: rounds.options,
      startedAt: rounds.startedAt,
      endedAt: rounds.endedAt,
      language: languages.name,
      filePath: clips.filePath,
    })
    .from(rounds)
    .innerJoin(clips, eq(rounds.clipId, clips.id))
    .innerJoin(languages, eq(clips.languageId, languages.id))
    .where(eq(rounds.gameId, gameId))
    .orderBy(asc(rounds.number));
}

async function guessesOf(roundIds: number[], userId: string) {
  if (roundIds.length === 0) return new Map<number, { text: string; correct: boolean }>();
  const rows = await db
    .select({ roundId: guesses.roundId, text: guesses.text, correct: guesses.correct })
    .from(guesses)
    .where(and(inArray(guesses.roundId, roundIds), eq(guesses.userId, userId)));
  return new Map(rows.map((row) => [row.roundId, { text: row.text, correct: row.correct }]));
}

const deadlineOf = (round: RoundRow) => round.startedAt.getTime() + SOLO_ROUND_MS;
const isLate = (round: RoundRow, now: Date) => now.getTime() > deadlineOf(round) + LATE_GRACE_MS;

// Ends a round, with the player's guess or without one, and ends the game after the last round.
// Only one request can end a round: a second one finds it already ended and changes nothing.
async function closeRound(gameId: number, round: RoundRow, endedAt: Date, guess: { userId: string; text: string; correct: boolean } | null) {
  return db.transaction(async (tx) => {
    const closed = await tx
      .update(rounds)
      .set({ endedAt })
      .where(and(eq(rounds.id, round.id), isNull(rounds.endedAt)))
      .returning({ id: rounds.id });
    if (closed.length === 0) return false;
    if (guess) await tx.insert(guesses).values({ roundId: round.id, ...guess });
    if (round.number >= SOLO_ROUNDS) {
      await tx
        .update(games)
        .set({ status: "finished", endedAt })
        .where(and(eq(games.id, gameId), eq(games.status, "running")));
    }
    return true;
  });
}

// A round whose time ran out with no answer counts as wrong. Closed here, the next time anything looks at the game.
async function closeIfOverdue(gameId: number, status: string, latest: RoundRow | undefined, now: Date) {
  if (status !== "running" || !latest || latest.endedAt || !isLate(latest, now)) return false;
  return closeRound(gameId, latest, new Date(deadlineOf(latest)), null);
}

// The game as the page may see it. Answers only for rounds that are over.
async function stateOf(gameId: number, userId: string, now: Date): Promise<SoloState> {
  let game = await ownGame(gameId, userId);
  let all = await roundsOf(gameId);
  if (await closeIfOverdue(gameId, game.status, all.at(-1), now)) {
    game = await ownGame(gameId, userId);
    all = await roundsOf(gameId);
  }
  const picks = await guessesOf(
    all.map((round) => round.id),
    userId,
  );
  const resultOf = (round: RoundRow) => {
    const guess = picks.get(round.id);
    return { answer: round.language, picked: guess?.text ?? null, correct: guess?.correct ?? false };
  };

  const latest = all.at(-1);
  // A round of a stopped game that was never answered is over too.
  const open = Boolean(latest && !latest.endedAt && game.status === "running");
  return {
    id: game.id,
    status: game.status,
    totalRounds: SOLO_ROUNDS,
    score: [...picks.values()].filter((guess) => guess.correct).length,
    round: latest
      ? {
          number: latest.number,
          options: latest.options ?? [],
          open,
          msLeft: open ? Math.max(0, deadlineOf(latest) - now.getTime()) : 0,
          result: open ? null : resultOf(latest),
        }
      : null,
    results: game.status === "finished" ? all.map((round) => ({ number: round.number, ...resultOf(round) })) : null,
  };
}

// Hands out the next clip: a language not used yet in this game, and 5 buttons. Its 30 seconds start now.
async function addRound(gameId: number, number: number, used: ReadonlySet<string>, now: Date) {
  const [clip] = await pickClips(1, used);
  if (!clip) throw new SoloGameError("not-enough-clips");
  const options = pickOptions(clip.language, await languagesWithClips());
  // If two requests race for the same round, the unique (game, number) keeps only the first.
  await db.insert(rounds).values({ gameId, clipId: clip.id, number, options, startedAt: now }).onConflictDoNothing();
}

// The player's unfinished web game, if there is one.
export async function currentSoloGame(userId: string, clock: Clock = realClock) {
  const [game] = await db
    .select({ id: games.id })
    .from(games)
    .where(and(eq(games.startedBy, userId), eq(games.playedOn, "web"), eq(games.status, "running")))
    .orderBy(desc(games.id))
    .limit(1);
  return game ? stateOf(game.id, userId, clock()) : null;
}

// Any of the player's own web games, finished ones too.
export function soloGame(gameId: number, userId: string, clock: Clock = realClock) {
  return stateOf(gameId, userId, clock());
}

// Ends running web games early, as "stopped", and closes their open round. Says how many it stopped.
async function stopRunning(which: SQL | undefined, now: Date) {
  const stopped = await db
    .update(games)
    .set({ status: "stopped", endedAt: now })
    .where(and(which, eq(games.playedOn, "web"), eq(games.status, "running")))
    .returning({ id: games.id });
  if (stopped.length > 0) {
    await db
      .update(rounds)
      .set({ endedAt: now })
      .where(and(inArray(rounds.gameId, stopped.map((game) => game.id)), isNull(rounds.endedAt)));
  }
  return stopped.length;
}

// The Quit button: the player ends their own game early. Quitting a game that's already over changes nothing.
export async function quitSoloGame(gameId: number, userId: string, clock: Clock = realClock) {
  await ownGame(gameId, userId);
  await stopRunning(and(eq(games.id, gameId), eq(games.startedBy, userId)), clock());
  return null;
}

// A new game stops the player's unfinished one, then hands out the first clip.
export async function startSoloGame(userId: string, clock: Clock = realClock) {
  const available = await languagesWithClips();
  if (available.length < Math.max(SOLO_ROUNDS, OPTIONS_PER_ROUND)) throw new SoloGameError("not-enough-clips");

  const now = clock();
  await stopRunning(eq(games.startedBy, userId), now);

  const [game] = await db
    .insert(games)
    .values({ playedOn: "web", startedBy: userId, difficulty: "easy", startedAt: now })
    .returning({ id: games.id });
  if (!game) throw new Error("Couldn't save the game");
  try {
    await addRound(game.id, 1, new Set(), now);
  } catch (error) {
    await db.update(games).set({ status: "failed", endedAt: now }).where(eq(games.id, game.id));
    throw error;
  }
  return stateOf(game.id, userId, now);
}

// The latest round of a running game. Refuses anything but the round being played.
async function playableRound(gameId: number, userId: string, number: number) {
  const game = await ownGame(gameId, userId);
  const latest = (await roundsOf(gameId)).at(-1);
  if (game.status !== "running") throw new SoloGameError("game-over");
  if (!latest || latest.number !== number) throw new SoloGameError("not-current");
  return latest;
}

// The player's one guess for the round. Checked against the round's own buttons, here on the server.
export async function answerSoloRound(gameId: number, userId: string, number: number, option: string, clock: Clock = realClock) {
  const now = clock();
  const latest = await playableRound(gameId, userId, number);
  if (latest.endedAt) throw new SoloGameError("already-answered");
  if (!(latest.options ?? []).includes(option)) throw new SoloGameError("not-an-option");
  if (isLate(latest, now)) {
    await closeRound(gameId, latest, new Date(deadlineOf(latest)), null);
    throw new SoloGameError("too-late");
  }
  const correct = option === latest.language;
  if (!(await closeRound(gameId, latest, now, { userId, text: option, correct }))) {
    throw new SoloGameError("already-answered");
  }
  return stateOf(gameId, userId, now);
}

// Ends the round with no answer, which counts as wrong: the time ran out on the page, or the clip
// wouldn't load and the player skipped it. Asking again for a round that's already over changes nothing.
export async function skipSoloRound(gameId: number, userId: string, number: number, clock: Clock = realClock) {
  const now = clock();
  const latest = await playableRound(gameId, userId, number);
  if (!latest.endedAt) {
    const endedAt = new Date(Math.min(now.getTime(), deadlineOf(latest)));
    await closeRound(gameId, latest, endedAt, null);
  }
  return stateOf(gameId, userId, now);
}

// The Next button: hands out the next clip once the current one is over.
export async function nextSoloRound(gameId: number, userId: string, clock: Clock = realClock) {
  const now = clock();
  const game = await ownGame(gameId, userId);
  const all = await roundsOf(gameId);
  await closeIfOverdue(gameId, game.status, all.at(-1), now);
  const state = await stateOf(gameId, userId, now);
  if (state.status !== "running") throw new SoloGameError("game-over");
  if (state.round?.open) throw new SoloGameError("round-open");

  const number = (state.round?.number ?? 0) + 1;
  await addRound(gameId, number, new Set(all.map((round) => round.language)), now);
  return stateOf(gameId, userId, now);
}

// Where the clip of one of the player's own rounds is. Only rounds already handed out exist, so this is
// the current clip or a past one, never one still to come.
export async function soloClipPath(gameId: number, userId: string, number: number) {
  await ownGame(gameId, userId);
  const [row] = await db
    .select({ filePath: clips.filePath })
    .from(rounds)
    .innerJoin(clips, eq(rounds.clipId, clips.id))
    .where(and(eq(rounds.gameId, gameId), eq(rounds.number, number)));
  if (!row) throw new SoloGameError("not-found");
  return row.filePath;
}
