import { expect, test } from "bun:test";
import { buildHistory, newestFirst, type PlayedGame } from "./history";

const game = (id: number, day: number, status: PlayedGame["status"] = "finished"): PlayedGame => ({
  id,
  status,
  startedAt: new Date(`2026-11-${String(day).padStart(2, "0")}T10:00:00Z`),
});

test("each game once, newest first, and the higher id first on the same start", () => {
  const sorted = newestFirst([game(1, 2), game(2, 5), game(1, 2), game(3, 5)]);
  expect(sorted.map((played) => played.id)).toEqual([3, 2, 1]);
});

test("each round shows the player's own guesses, and a round with none shows as not guessed", () => {
  const rounds = [
    { id: 10, gameId: 1, number: 1, language: "Welsh" },
    { id: 11, gameId: 1, number: 2, language: "Zulu" },
    { id: 20, gameId: 2, number: 1, language: "Basque" },
  ];
  const guesses = [
    { roundId: 10, text: "Breton", correct: false },
    { roundId: 10, text: "Welsh", correct: true },
    { roundId: 20, text: "Basque", correct: true },
  ];
  const [first, second] = buildHistory([game(1, 2), game(2, 3, "stopped")], rounds, guesses);
  expect(first).toEqual({
    date: "2026-11-02T10:00:00.000Z",
    status: "finished",
    correctRounds: 1,
    rounds: [
      { number: 1, language: "Welsh", guessed: true, correct: true, guesses: [{ text: "Breton", correct: false }, { text: "Welsh", correct: true }] },
      { number: 2, language: "Zulu", guessed: false, correct: false, guesses: [] },
    ],
  });
  expect(second).toMatchObject({ status: "stopped", correctRounds: 1 });
});
