import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "../../../platform/db";
import { clips, games, guesses, languages, rounds } from "../infrastructure/schema";

// The games this player has at least one guess in, newest first, with only their own guesses.
// A finished web solo game is theirs even if every clip ran out of time with no guess.
// Running games stay out: the language of a round in play is the answer.
export async function getHistory(userId: string) {
  const guessedIn = await db
    .selectDistinct({ id: games.id, status: games.status, startedAt: games.startedAt })
    .from(guesses)
    .innerJoin(rounds, eq(guesses.roundId, rounds.id))
    .innerJoin(games, eq(rounds.gameId, games.id))
    .where(and(eq(guesses.userId, userId), ne(games.status, "running")));
  const soloFinished = await db
    .select({ id: games.id, status: games.status, startedAt: games.startedAt })
    .from(games)
    .where(and(eq(games.startedBy, userId), eq(games.playedOn, "web"), eq(games.status, "finished")));
  const played = [...new Map([...guessedIn, ...soloFinished].map((game) => [game.id, game])).values()].sort(
    (a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id,
  );
  if (played.length === 0) return [];

  const allRounds = await db
    .select({ id: rounds.id, gameId: rounds.gameId, number: rounds.number, language: languages.name })
    .from(rounds)
    .innerJoin(clips, eq(rounds.clipId, clips.id))
    .innerJoin(languages, eq(clips.languageId, languages.id))
    .where(
      inArray(
        rounds.gameId,
        played.map((game) => game.id),
      ),
    )
    .orderBy(asc(rounds.number));

  const ownGuesses = await db
    .select({ roundId: guesses.roundId, text: guesses.text, correct: guesses.correct })
    .from(guesses)
    .where(
      and(
        eq(guesses.userId, userId),
        inArray(
          guesses.roundId,
          allRounds.map((round) => round.id),
        ),
      ),
    )
    .orderBy(asc(guesses.createdAt), asc(guesses.id));

  return played.map((game) => {
    const gameRounds = allRounds
      .filter((round) => round.gameId === game.id)
      .map((round) => {
        const roundGuesses = ownGuesses
          .filter((guess) => guess.roundId === round.id)
          .map(({ text, correct }) => ({ text, correct }));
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
