// The game timings in Postgres: one row, kept to one by a check in the schema.
import { db } from "../../../platform/db";
import type { SettingsRepository } from "../application/ports";
import { gameSettings } from "./schema";

export const settingsRepository: SettingsRepository = {
  async load() {
    const [row] = await db.select().from(gameSettings).limit(1);
    if (!row) return null;
    const { countdownSeconds, answersOpen, answerSeconds, timerStart } = row;
    return { countdownSeconds, answersOpen, answerSeconds, timerStart };
  },

  async save(settings) {
    await db
      .insert(gameSettings)
      .values({ id: 1, ...settings })
      .onConflictDoUpdate({ target: gameSettings.id, set: settings });
  },
};
