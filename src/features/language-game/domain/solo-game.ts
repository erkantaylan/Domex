// The rules of the solo game on the website, at /play. One player, 10 clips from 10 languages, 5 buttons per clip.
// These are rules about a game that's already loaded: no database and no clock of their own. The steps that
// load a game, apply a rule and save the change are in application/solo-game/.

import { OPTIONS_PER_ROUND } from "./picking";

export const SOLO_ROUNDS = 10;
// Fixed for the web game. The Discord game's timings on the dashboard don't apply here.
export const SOLO_ROUND_MS = 30_000;
// An answer sent just before the end can take a moment to arrive.
export const LATE_GRACE_MS = 2_000;

export type GameStatus = "running" | "finished" | "stopped" | "failed";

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

// A round as it was saved: its clip, its 5 buttons, when it started and ended, and the player's guess if any.
export type SoloRoundRecord = {
  id: number;
  number: number;
  options: string[];
  startedAt: Date;
  endedAt: Date | null;
  language: string;
  filePath: string;
  guess: { text: string; correct: boolean } | null;
};

// One player's web game, with its rounds in order.
export type SoloGame = { id: number; status: GameStatus; rounds: SoloRoundRecord[] };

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
  status: GameStatus;
  totalRounds: number;
  // Right answers so far.
  score: number;
  // The latest round handed out.
  round: SoloRound | null;
  // Every round, once the game is finished.
  results: SoloResult[] | null;
};

type Timed = { startedAt: Date };

export const deadlineOf = (round: Timed) => round.startedAt.getTime() + SOLO_ROUND_MS;
export const isLate = (round: Timed, now: Date) => now.getTime() > deadlineOf(round) + LATE_GRACE_MS;

// Ending the last round ends the game.
export const isLastRound = (round: { number: number }) => round.number >= SOLO_ROUNDS;

// A game needs 10 different languages, and every round needs 5 buttons.
export const enoughLanguagesToStart = (languages: number) => languages >= Math.max(SOLO_ROUNDS, OPTIONS_PER_ROUND);

// The round whose time ran out with no answer, if there is one. It counts as wrong, and it's closed
// the next time anything looks at the game.
export function overdueRound(game: SoloGame, now: Date) {
  const latest = game.rounds.at(-1);
  if (game.status !== "running" || !latest || latest.endedAt || !isLate(latest, now)) return null;
  return latest;
}

function resultOf(round: SoloRoundRecord) {
  return { answer: round.language, picked: round.guess?.text ?? null, correct: round.guess?.correct ?? false };
}

// The game as the page may see it. Answers only for rounds that are over, and never a file path.
export function soloStateOf(game: SoloGame, now: Date): SoloState {
  const latest = game.rounds.at(-1);
  // A round of a stopped game that was never answered is over too.
  const open = Boolean(latest && !latest.endedAt && game.status === "running");
  return {
    id: game.id,
    status: game.status,
    totalRounds: SOLO_ROUNDS,
    score: game.rounds.filter((round) => round.guess?.correct).length,
    round: latest
      ? {
          number: latest.number,
          options: latest.options,
          open,
          msLeft: open ? Math.max(0, deadlineOf(latest) - now.getTime()) : 0,
          result: open ? null : resultOf(latest),
        }
      : null,
    results: game.status === "finished" ? game.rounds.map((round) => ({ number: round.number, ...resultOf(round) })) : null,
  };
}

// The latest round of a running game. Refuses anything but the round being played.
export function playableRound(game: SoloGame, number: number) {
  const latest = game.rounds.at(-1);
  if (game.status !== "running") throw new SoloGameError("game-over");
  if (!latest || latest.number !== number) throw new SoloGameError("not-current");
  return latest;
}

// Checks the player's one guess for the round, against the round's own buttons.
// A late answer isn't an error here: the round still has to be closed, so the caller does that first.
export function checkAnswer(round: SoloRoundRecord, option: string, now: Date): { late: true } | { late: false; correct: boolean } {
  if (round.endedAt) throw new SoloGameError("already-answered");
  if (!round.options.includes(option)) throw new SoloGameError("not-an-option");
  if (isLate(round, now)) return { late: true };
  return { late: false, correct: option === round.language };
}

// A skipped round ends now, but never later than its deadline.
export const skipEndOf = (round: Timed, now: Date) => new Date(Math.min(now.getTime(), deadlineOf(round)));

// The Next button works only in a running game whose current clip is over. Gives the next round's number.
export function nextRoundNumber(state: SoloState) {
  if (state.status !== "running") throw new SoloGameError("game-over");
  if (state.round?.open) throw new SoloGameError("round-open");
  return (state.round?.number ?? 0) + 1;
}

// The languages already played in this game, so the next clip is a new one.
export const usedLanguages = (game: SoloGame) => new Set(game.rounds.map((round) => round.language));

// Where the clip of a round is. Only rounds already handed out exist, so this is the current clip
// or a past one, never one still to come.
export function clipPathOf(game: SoloGame, number: number) {
  const round = game.rounds.find((candidate) => candidate.number === number);
  if (!round) throw new SoloGameError("not-found");
  return round.filePath;
}
