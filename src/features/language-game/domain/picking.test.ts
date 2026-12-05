import { expect, test } from "bun:test";
import { OPTIONS_PER_ROUND, pickClips, pickOptions, shuffle, type Clip } from "./picking";

// Pure rules: no database, so these run in a blink.
const LANGUAGES = ["Tagalog", "Welsh", "Basque", "Zulu", "Icelandic", "Quechua", "Maori"];
// Two clips per language, so picking has to skip the second one.
const CLIPS: Clip[] = LANGUAGES.flatMap((language, i) => [
  { id: i * 2, filePath: `assets/${language}/a.mp3`, language },
  { id: i * 2 + 1, filePath: `assets/${language}/b.mp3`, language },
]);

test("a shuffle keeps every item and doesn't change the list it was given", () => {
  const before = [...LANGUAGES];
  expect(shuffle(LANGUAGES).sort()).toEqual([...LANGUAGES].sort());
  expect(LANGUAGES).toEqual(before);
});

test("picked clips are all from different languages", () => {
  for (let i = 0; i < 20; i++) {
    const picked = pickClips(CLIPS, 3);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((clip) => clip.language)).size).toBe(3);
  }
});

test("languages to skip are never picked, and there may be fewer clips than asked for", () => {
  const skip = new Set(LANGUAGES.slice(0, 5));
  for (let i = 0; i < 20; i++) {
    const picked = pickClips(CLIPS, 3, skip);
    expect(picked.map((clip) => clip.language).sort()).toEqual(["Maori", "Quechua"]);
  }
  expect(pickClips([], 1)).toEqual([]);
});

test("the options are the right language and 4 different others", () => {
  for (let i = 0; i < 20; i++) {
    const options = pickOptions("Welsh", LANGUAGES);
    expect(options).toHaveLength(OPTIONS_PER_ROUND);
    expect(new Set(options).size).toBe(OPTIONS_PER_ROUND);
    expect(options).toContain("Welsh");
    expect(options.every((option) => LANGUAGES.includes(option))).toBe(true);
  }
});
