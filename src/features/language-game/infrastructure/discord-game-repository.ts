// The Discord games in Postgres: every game, round and guess, saved as they're played.
import { and, eq } from "drizzle-orm";
import { db } from "../../../platform/db";
import type { DiscordGameRepository } from "../application/ports";
import { games, guesses, rounds } from "./schema";

export const discordGameRepository: DiscordGameRepository = {
  async create({ guildId, channelId, startedBy, difficulty }) {
    const [row] = await db.insert(games).values({ guildId, channelId, startedBy, difficulty }).returning({ id: games.id });
    if (!row) throw new Error("Couldn't save the game");
    return row.id;
  },

  async end(gameId, status) {
    await db.update(games).set({ status, endedAt: new Date() }).where(eq(games.id, gameId));
  },

  async addRound({ gameId, clipId, number, options }) {
    const [row] = await db.insert(rounds).values({ gameId, clipId, number, options }).returning({ id: rounds.id });
    if (!row) throw new Error("Couldn't save the round");
    return row.id;
  },

  async endRound(roundId) {
    await db.update(rounds).set({ endedAt: new Date() }).where(eq(rounds.id, roundId));
  },

  async saveGuess({ roundId, userId, text, correct }) {
    await db.insert(guesses).values({ roundId, userId, text, correct });
  },

  async failLeftoverGames() {
    await db
      .update(games)
      .set({ status: "failed", endedAt: new Date() })
      .where(and(eq(games.status, "running"), eq(games.playedOn, "discord")));
  },
};
