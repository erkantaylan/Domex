import { expect, test } from "bun:test";
import { addPoint, isRightGuess, normalise, scoreboard } from "./discord-game";

test("capitals and extra spaces don't count against a guess", () => {
  expect(normalise("  Old   Church\tSlavonic ")).toBe("old church slavonic");
  expect(isRightGuess(" TAGALOG ", "Tagalog")).toBe(true);
  expect(isRightGuess("Tagalo", "Tagalog")).toBe(false);
});

test("the scoreboard is best first, with a point per right answer", () => {
  const scores = new Map<string, number>();
  addPoint(scores, "ana");
  addPoint(scores, "ben");
  addPoint(scores, "ben");
  expect(scoreboard(scores)).toEqual([
    { userId: "ben", score: 2 },
    { userId: "ana", score: 1 },
  ]);
  expect(scoreboard(new Map())).toEqual([]);
});
