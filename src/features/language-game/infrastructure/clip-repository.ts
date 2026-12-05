// The imported clips in Postgres, for picking a game's clips and buttons.
import { eq } from "drizzle-orm";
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
};
