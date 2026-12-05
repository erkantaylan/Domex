// "My games": the games this player has at least one guess in, newest first, with only their own guesses.
import { buildHistory, newestFirst } from "../domain/history";
import type { HistoryRepository } from "./ports";

// A finished web solo game is theirs even if every clip ran out of time with no guess.
// Running games stay out: the language of a round in play is the answer.
export async function getHistory(history: HistoryRepository, userId: string) {
  const played = newestFirst([...(await history.gamesGuessedIn(userId)), ...(await history.finishedSoloGames(userId))]);
  if (played.length === 0) return [];
  const rounds = await history.roundsOf(played.map((game) => game.id));
  const guesses = await history.guessesBy(
    userId,
    rounds.map((round) => round.id),
  );
  return buildHistory(played, rounds, guesses);
}
