import { expect, test } from "bun:test";
import {
  checkAnswer,
  clipPathOf,
  enoughLanguagesToStart,
  isLastRound,
  isLate,
  LATE_GRACE_MS,
  nextRoundNumber,
  overdueRound,
  playableRound,
  skipEndOf,
  SOLO_ROUND_MS,
  SOLO_ROUNDS,
  soloStateOf,
  usedLanguages,
  type SoloGame,
  type SoloProblem,
  type SoloRoundRecord,
} from "./solo-game";

// The solo game's rules on games built by hand: no database, no waiting.
const START = new Date("2026-12-01T10:00:00Z");
const at = (ms: number) => new Date(START.getTime() + ms);

function round(number: number, changes: Partial<SoloRoundRecord> = {}): SoloRoundRecord {
  return {
    id: 100 + number,
    number,
    options: ["Welsh", "Basque", "Zulu", "Tagalog", "Maori"],
    startedAt: START,
    endedAt: null,
    language: "Welsh",
    filePath: `assets/Welsh/${number}.mp3`,
    guess: null,
    ...changes,
  };
}

const game = (rounds: SoloRoundRecord[], status: SoloGame["status"] = "running"): SoloGame => ({ id: 7, status, rounds });

function problemOf(action: () => unknown): SoloProblem | "no error" {
  try {
    action();
    return "no error";
  } catch (error) {
    return (error as { problem: SoloProblem }).problem;
  }
}

test("an open round hides its answer and shows the time left", () => {
  const state = soloStateOf(game([round(1)]), at(12_000));
  expect(state.round).toEqual({ number: 1, options: round(1).options, open: true, msLeft: SOLO_ROUND_MS - 12_000, result: null });
  expect(JSON.stringify(state)).not.toContain("Welsh/");
  expect(state.results).toBeNull();
});

test("a round that's over shows the answer and the pick, and the score counts right guesses", () => {
  const rounds = [
    round(1, { endedAt: at(5000), guess: { text: "Welsh", correct: true } }),
    round(2, { endedAt: at(5000), language: "Zulu", guess: { text: "Basque", correct: false } }),
  ];
  const state = soloStateOf(game(rounds), at(6000));
  expect(state.score).toBe(1);
  expect(state.round).toMatchObject({ number: 2, open: false, msLeft: 0, result: { answer: "Zulu", picked: "Basque", correct: false } });
});

test("results come only once the game is finished, and a stopped game's open round counts as over", () => {
  const finished = soloStateOf(game([round(1, { endedAt: at(1) })], "finished"), at(2));
  expect(finished.results).toEqual([{ number: 1, answer: "Welsh", picked: null, correct: false }]);
  const stopped = soloStateOf(game([round(1)], "stopped"), at(2));
  expect(stopped.round).toMatchObject({ open: false, result: { answer: "Welsh" } });
  expect(stopped.results).toBeNull();
});

test("an answer is late only after the 30 seconds and the grace for the network", () => {
  expect(isLate(round(1), at(SOLO_ROUND_MS + LATE_GRACE_MS))).toBe(false);
  expect(isLate(round(1), at(SOLO_ROUND_MS + LATE_GRACE_MS + 1))).toBe(true);
});

test("a round is overdue only while it's open, late, and in a running game", () => {
  const late = at(SOLO_ROUND_MS + LATE_GRACE_MS + 1);
  expect(overdueRound(game([round(1)]), late)?.number).toBe(1);
  expect(overdueRound(game([round(1)]), at(1000))).toBeNull();
  expect(overdueRound(game([round(1, { endedAt: at(1) })]), late)).toBeNull();
  expect(overdueRound(game([round(1)], "stopped"), late)).toBeNull();
  expect(overdueRound(game([]), late)).toBeNull();
});

test("only the round being played can be answered or skipped", () => {
  const two = game([round(1, { endedAt: at(1) }), round(2)]);
  expect(playableRound(two, 2).number).toBe(2);
  expect(problemOf(() => playableRound(two, 1))).toBe("not-current");
  expect(problemOf(() => playableRound(game([]), 1))).toBe("not-current");
  expect(problemOf(() => playableRound(game([round(1)], "finished"), 1))).toBe("game-over");
});

test("a guess must be one of the round's buttons, once, in time", () => {
  expect(checkAnswer(round(1), "Welsh", at(1000))).toEqual({ late: false, correct: true });
  expect(checkAnswer(round(1), "Zulu", at(1000))).toEqual({ late: false, correct: false });
  expect(checkAnswer(round(1), "Zulu", at(SOLO_ROUND_MS + LATE_GRACE_MS + 1))).toEqual({ late: true });
  expect(problemOf(() => checkAnswer(round(1), "Klingon", at(1000)))).toBe("not-an-option");
  expect(problemOf(() => checkAnswer(round(1, { endedAt: at(1) }), "Welsh", at(1000)))).toBe("already-answered");
});

test("a skipped round ends now, but never after its deadline", () => {
  expect(skipEndOf(round(1), at(4000))).toEqual(at(4000));
  expect(skipEndOf(round(1), at(SOLO_ROUND_MS * 3))).toEqual(at(SOLO_ROUND_MS));
});

test("Next works only after the current clip, in a running game", () => {
  const state = (rounds: SoloRoundRecord[], status: SoloGame["status"] = "running") => soloStateOf(game(rounds, status), at(1000));
  expect(nextRoundNumber(state([round(1, { endedAt: at(1) })]))).toBe(2);
  expect(problemOf(() => nextRoundNumber(state([round(1)])))).toBe("round-open");
  expect(problemOf(() => nextRoundNumber(state([round(1, { endedAt: at(1) })], "stopped")))).toBe("game-over");
});

test("the last round ends the game, and a game needs 10 languages", () => {
  expect(isLastRound(round(SOLO_ROUNDS))).toBe(true);
  expect(isLastRound(round(SOLO_ROUNDS - 1))).toBe(false);
  expect(enoughLanguagesToStart(SOLO_ROUNDS)).toBe(true);
  expect(enoughLanguagesToStart(SOLO_ROUNDS - 1)).toBe(false);
});

test("clips are found only for rounds handed out, and used languages are remembered", () => {
  const two = game([round(1, { endedAt: at(1) }), round(2, { language: "Zulu" })]);
  expect(clipPathOf(two, 2)).toBe("assets/Welsh/2.mp3");
  expect(problemOf(() => clipPathOf(two, 3))).toBe("not-found");
  expect([...usedLanguages(two)].sort()).toEqual(["Welsh", "Zulu"]);
});
