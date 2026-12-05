// A player's own past games, for "My games": put together from what was saved, with no database here.
import type { GameStatus } from "./game-status";

export type PlayedGame = { id: number; status: GameStatus; startedAt: Date };
export type PlayedRound = { id: number; gameId: number; number: number; language: string };
export type OwnGuess = { roundId: number; text: string; correct: boolean };

export type HistoryRound = {
  number: number;
  language: string;
  guessed: boolean;
  correct: boolean;
  guesses: { text: string; correct: boolean }[];
};
export type HistoryGame = { date: string; status: GameStatus; correctRounds: number; rounds: HistoryRound[] };

// Each game once, newest first.
export function newestFirst(games: PlayedGame[]) {
  return [...new Map(games.map((game) => [game.id, game])).values()].sort(
    (a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id,
  );
}

// Every round of each game, with only the player's own guesses. rounds and guesses come in the order
// to show them: rounds by number, guesses by when they were made.
export function buildHistory(played: PlayedGame[], rounds: PlayedRound[], guesses: OwnGuess[]): HistoryGame[] {
  return played.map((game) => {
    const gameRounds = rounds
      .filter((round) => round.gameId === game.id)
      .map((round) => {
        const roundGuesses = guesses.filter((guess) => guess.roundId === round.id).map(({ text, correct }) => ({ text, correct }));
        return {
          number: round.number,
          language: round.language,
          guessed: roundGuesses.length > 0,
          correct: roundGuesses.some((guess) => guess.correct),
          guesses: roundGuesses,
        };
      });
    return {
      date: game.startedAt.toISOString(),
      status: game.status,
      correctRounds: gameRounds.filter((round) => round.correct).length,
      rounds: gameRounds,
    };
  });
}
