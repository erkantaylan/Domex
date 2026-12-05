import { eq } from "drizzle-orm";
import { db } from "../../../platform/db";
import { clips, languages } from "../infrastructure/schema";

// Picking clips and answer buttons, shared by the Discord game (game.ts) and the web solo game (solo-game.ts).

// An easy round shows this many buttons: the right language and 4 others.
export const OPTIONS_PER_ROUND = 5;

export type PickedClip = { id: number; filePath: string; language: string };

// Picks clips from different languages, at random. Languages in `skip` are left out.
export async function pickClips(howMany: number, skip: ReadonlySet<string> = new Set()): Promise<PickedClip[]> {
  const all = await db
    .select({ id: clips.id, filePath: clips.filePath, language: languages.name })
    .from(clips)
    .innerJoin(languages, eq(clips.languageId, languages.id));

  const shuffled = all
    .map((clip) => ({ clip, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ clip }) => clip);

  const picked = new Map<string, PickedClip>();
  for (const clip of shuffled) {
    if (!picked.has(clip.language) && !skip.has(clip.language)) picked.set(clip.language, clip);
    if (picked.size === howMany) break;
  }
  return [...picked.values()];
}

export function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

// The right language and 4 random other ones, in a random order.
export function pickOptions(right: string, all: string[]) {
  const wrong = shuffle(all.filter((name) => name !== right)).slice(0, OPTIONS_PER_ROUND - 1);
  return shuffle([right, ...wrong]);
}

export async function languagesWithClips() {
  const rows = await db
    .selectDistinct({ name: languages.name })
    .from(languages)
    .innerJoin(clips, eq(clips.languageId, languages.id));
  return rows.map((row) => row.name);
}
