// Picking clips and answer buttons, shared by the Discord game and the web solo game.
// The clips to choose from come in as a list, so this needs no database and tests need no Postgres.

// An easy round shows this many buttons: the right language and 4 others.
export const OPTIONS_PER_ROUND = 5;

// A clip as the games use it: where its file is, and which language it is.
export type Clip = { id: number; filePath: string; language: string };

export function shuffle<T>(items: readonly T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

// Picks clips from different languages, at random. Languages in `skip` are left out.
// Gives back fewer than asked for when there aren't enough languages.
export function pickClips(all: readonly Clip[], howMany: number, skip: ReadonlySet<string> = new Set()): Clip[] {
  const picked = new Map<string, Clip>();
  for (const clip of shuffle(all)) {
    if (picked.size === howMany) break;
    if (!picked.has(clip.language) && !skip.has(clip.language)) picked.set(clip.language, clip);
  }
  return [...picked.values()];
}

// The right language and 4 random other ones, in a random order.
export function pickOptions(right: string, all: readonly string[]) {
  const wrong = shuffle(all.filter((name) => name !== right)).slice(0, OPTIONS_PER_ROUND - 1);
  return shuffle([right, ...wrong]);
}
