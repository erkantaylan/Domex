// A player's past games in Postgres. Four plain reads; domain/history.ts puts them together.
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "../../../platform/db";
import type { HistoryRepository } from "../application/ports";
import { clips, games, guesses, languages, rounds } from "./schema";

export const historyRepository: HistoryRepository = {
  gamesGuessedIn: (userId) =>
    db
      .selectDistinct({ id: games.id, status: games.status, startedAt: games.startedAt })
      .from(guesses)
      .innerJoin(rounds, eq(guesses.roundId, rounds.id))
      .innerJoin(games, eq(rounds.gameId, games.id))
      .where(and(eq(guesses.userId, userId), ne(games.status, "running"))),

  finishedSoloGames: (userId) =>
    db
      .select({ id: games.id, status: games.status, startedAt: games.startedAt })
      .from(games)
      .where(and(eq(games.startedBy, userId), eq(games.playedOn, "web"), eq(games.status, "finished"))),

  roundsOf: (gameIds) =>
    db
      .select({ id: rounds.id, gameId: rounds.gameId, number: rounds.number, language: languages.name })
      .from(rounds)
      .innerJoin(clips, eq(rounds.clipId, clips.id))
      .innerJoin(languages, eq(clips.languageId, languages.id))
      .where(inArray(rounds.gameId, gameIds))
      .orderBy(asc(rounds.number)),

  guessesBy: (userId, roundIds) =>
    db
      .select({ roundId: guesses.roundId, text: guesses.text, correct: guesses.correct })
      .from(guesses)
      .where(and(eq(guesses.userId, userId), inArray(guesses.roundId, roundIds)))
      .orderBy(asc(guesses.createdAt), asc(guesses.id)),
};
