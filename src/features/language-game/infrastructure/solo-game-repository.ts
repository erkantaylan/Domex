// The web solo games in Postgres. They're saved in the same tables as Discord games: played_on is "web",
// with no server or channel. Rows are turned into the domain's SoloGame here, so no drizzle row leaves this file.
import { and, asc, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { db } from "../../../platform/db";
import type { SoloGameRepository } from "../application/ports";
import type { SoloRoundRecord } from "../domain/solo-game";
import { clips, games, guesses, languages, rounds } from "./schema";

async function roundsOf(gameId: number) {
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

// Ends running web games early, as "stopped", and closes their open round. Says how many it stopped.
// The status only changes where it's still "running", so a game that just finished stays finished.
async function stopRunning(which: SQL | undefined, at: Date) {
  const stopped = await db
    .update(games)
    .set({ status: "stopped", endedAt: at })
    .where(and(which, eq(games.playedOn, "web"), eq(games.status, "running")))
    .returning({ id: games.id });
  if (stopped.length > 0) {
    await db
      .update(rounds)
      .set({ endedAt: at })
      .where(and(inArray(rounds.gameId, stopped.map((game) => game.id)), isNull(rounds.endedAt)));
  }
  return stopped.length;
}

export const soloGameRepository: SoloGameRepository = {
  async load(gameId, userId) {
    const [game] = await db
      .select({ id: games.id, status: games.status })
      .from(games)
      .where(and(eq(games.id, gameId), eq(games.startedBy, userId), eq(games.playedOn, "web")));
    if (!game) return null;
    const rows = await roundsOf(gameId);
    const picks = await guessesOf(
      rows.map((row) => row.id),
      userId,
    );
    const records: SoloRoundRecord[] = rows.map((row) => ({ ...row, options: row.options ?? [], guess: picks.get(row.id) ?? null }));
    return { id: game.id, status: game.status, rounds: records };
  },

  async latestRunning(userId) {
    const [game] = await db
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.startedBy, userId), eq(games.playedOn, "web"), eq(games.status, "running")))
      .orderBy(desc(games.id))
      .limit(1);
    return game?.id ?? null;
  },

  async create(userId, startedAt) {
    const [game] = await db
      .insert(games)
      .values({ playedOn: "web", startedBy: userId, difficulty: "easy", startedAt })
      .returning({ id: games.id });
    if (!game) throw new Error("Couldn't save the game");
    return game.id;
  },

  async markFailed(gameId, at) {
    await db.update(games).set({ status: "failed", endedAt: at }).where(eq(games.id, gameId));
  },

  // If two requests race for the same round, the unique (game, number) keeps only the first.
  async addRoundUnlessTaken(gameId, { number, clipId, options, startedAt }) {
    await db.insert(rounds).values({ gameId, clipId, number, options, startedAt }).onConflictDoNothing();
  },

  // Only one request can end a round: the update only matches while the round has no end yet, so a
  // second one finds it already ended and changes nothing. One transaction, so the guess and the
  // game's end are saved together with the round's.
  closeRoundOnce: ({ gameId, roundId, endedAt, guess, finishesGame }) =>
    db.transaction(async (tx) => {
      const closed = await tx
        .update(rounds)
        .set({ endedAt })
        .where(and(eq(rounds.id, roundId), isNull(rounds.endedAt)))
        .returning({ id: rounds.id });
      if (closed.length === 0) return false;
      if (guess) await tx.insert(guesses).values({ roundId, ...guess });
      if (finishesGame) {
        await tx
          .update(games)
          .set({ status: "finished", endedAt })
          .where(and(eq(games.id, gameId), eq(games.status, "running")));
      }
      return true;
    }),

  stopAllRunning: (userId, at) => stopRunning(eq(games.startedBy, userId), at),

  stopIfRunning: (gameId, userId, at) => stopRunning(and(eq(games.id, gameId), eq(games.startedBy, userId)), at),
};
