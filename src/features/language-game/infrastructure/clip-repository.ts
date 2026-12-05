// The imported clips in Postgres: for picking a game's clips and buttons, and for the dashboard.
import { count, eq } from "drizzle-orm";
import { db } from "../../../platform/db";
import type { ClipRepository } from "../application/ports";
import { clips, languages } from "./schema";

export const clipRepository: ClipRepository = {
  all: () =>
    db
      .select({ id: clips.id, filePath: clips.filePath, language: languages.name })
      .from(clips)
      .innerJoin(languages, eq(clips.languageId, languages.id)),

  async languagesWithClips() {
    const rows = await db
      .selectDistinct({ name: languages.name })
      .from(languages)
      .innerJoin(clips, eq(clips.languageId, languages.id));
    return rows.map((row) => row.name);
  },

  async paths() {
    const rows = await db.select({ filePath: clips.filePath }).from(clips);
    return rows.map((row) => row.filePath);
  },

  async count() {
    const [languageCount] = await db.select({ total: count() }).from(languages);
    const [clipCount] = await db.select({ total: count() }).from(clips);
    return { languages: languageCount?.total ?? 0, clips: clipCount?.total ?? 0 };
  },

  async record(language, filePath) {
    await db.insert(languages).values({ name: language }).onConflictDoNothing();
    const [row] = await db.select().from(languages).where(eq(languages.name, language));
    if (!row) throw new Error("Couldn't save the language");
    await db.insert(clips).values({ languageId: row.id, filePath }).onConflictDoNothing();
  },
};
