import { expect, test } from "bun:test";
import { NOT_A_PLAYER, gameMessage, guessReaction, pickReply } from "./game-messages";

// Every line the game can say, word for word. The game tests cover most of them in play; this covers the rest.
test("each game event has its exact line", () => {
  expect(gameMessage({ type: "game-starting", clips: 3, easy: false })).toBe(
    "Language Jungle! 3 clips are coming. Type the language here in this chat.",
  );
  expect(gameMessage({ type: "game-starting", clips: 3, easy: true })).toBe(
    "Language Jungle, easy mode! 3 clips are coming. Pick the language with the buttons.",
  );
  expect(gameMessage({ type: "round-starting", number: 1, total: 3, seconds: 0 })).toBe("Round 1 of 3!");
  expect(gameMessage({ type: "round-starting", number: 2, total: 3, seconds: 1 })).toBe("Round 2 of 3 starts in 1 second...");
  expect(gameMessage({ type: "round-starting", number: 3, total: 3, seconds: 5 })).toBe("Round 3 of 3 starts in 5 seconds...");
  expect(gameMessage({ type: "listen", answersOpen: true })).toBe("Listen!");
  expect(gameMessage({ type: "listen", answersOpen: false })).toBe("Listen! Answers open when the clip ends.");
  expect(gameMessage({ type: "answer-time", seconds: 30, answersJustOpened: false })).toBe("30 seconds left to answer!");
  expect(gameMessage({ type: "answer-time", seconds: 20, answersJustOpened: true })).toBe("Answers are open! 20 seconds left to answer!");
  expect(gameMessage({ type: "guess-right", userId: "1", language: "Tagalog" })).toBe("<@1> got it! It was Tagalog.");
  expect(gameMessage({ type: "time-up", language: "Tagalog" })).toBe("Time's up! It was Tagalog.");
  expect(gameMessage({ type: "easy-round-over", everyonePicked: true, language: "Tagalog", winners: ["1", "2"] })).toBe(
    "Everyone picked! It was Tagalog. <@1>, <@2> got it!",
  );
  expect(gameMessage({ type: "easy-round-over", everyonePicked: false, language: "Tagalog", winners: [] })).toBe(
    "Time's up! It was Tagalog. Nobody got it.",
  );
  expect(gameMessage({ type: "game-stopped" })).toBe("Game stopped.");
  expect(gameMessage({ type: "game-over", easy: false, scores: [] })).toBe("Game over! Nobody got one right this time.");
  expect(gameMessage({ type: "game-over", easy: true, scores: [{ userId: "1", score: 2 }, { userId: "2", score: 1 }] })).toBe(
    "Game over! Easy mode. <@1>: 2, <@2>: 1",
  );
  expect(gameMessage({ type: "game-failed" })).toBe("Something went wrong, so the game has ended.");
});

test("a counted guess gets a tick or a cross", () => {
  expect(guessReaction(true)).toBe("✅");
  expect(guessReaction(false)).toBe("❌");
});

test("each pick result has its exact reply", () => {
  expect(pickReply({ result: "round-over" })).toBe("This round is over.");
  expect(pickReply({ result: "not-a-player" })).toBe(NOT_A_PLAYER);
  expect(NOT_A_PLAYER).toBe("Only players who were in voice when the game started can answer.");
  expect(pickReply({ result: "already-picked" })).toBe("You already picked.");
  expect(pickReply({ result: "picked", option: "Tagalog" })).toBe("You picked Tagalog.");
});
