import { expect, spyOn, test } from "bun:test";
import type { GameEvent } from "../domain/discord-game";
import type { Clip } from "../domain/picking";
import { createDiscordGames } from "./discord-game";
import type { ClipRepository, DiscordGameRepository, GameTable, SettingsRepository } from "./ports";

// The Discord game with in-memory fakes behind its ports, for what the real database can't easily do:
// fail on cue. Whole games against Postgres, with the real wording, are in ../game.test.ts and ../easy-mode.test.ts.
const GUILD = "fake-guild";
const LANGUAGES = ["Welsh", "Basque", "Zulu", "Tagalog", "Maori", "Quechua"];
const CLIPS: Clip[] = LANGUAGES.map((language, id) => ({ id, filePath: `assets/${language}/1.mp3`, language }));

function fakes(changes: { games?: Partial<DiscordGameRepository>; clips?: Partial<ClipRepository>; settings?: Partial<SettingsRepository> } = {}) {
  const saved = { games: [] as number[], ended: [] as string[], guesses: [] as string[] };
  const games: DiscordGameRepository = {
    create: async () => saved.games.push(saved.games.length + 1),
    end: async (gameId, status) => void saved.ended.push(`${gameId} ${status}`),
    addRound: async ({ number }) => number,
    endRound: async () => {},
    saveGuess: async ({ userId, text }) => void saved.guesses.push(`${userId} ${text}`),
    failLeftoverGames: async () => {},
    ...changes.games,
  };
  const clips: ClipRepository = { all: async () => CLIPS, languagesWithClips: async () => LANGUAGES, ...changes.clips };
  const settings: SettingsRepository = { load: async () => null, save: async () => {}, ...changes.settings };
  return { ports: { games, clips, settings }, saved };
}

// A table whose clips play until the game cuts them off, and which writes down every event.
function fakeTable() {
  const events: GameEvent[] = [];
  const played: string[] = [];
  let endClip = () => {};
  const table: GameTable = {
    guildId: GUILD,
    channelId: "fake-channel",
    startedBy: "starter",
    countdownMs: 1,
    answerWindowMs: 60_000,
    tell: async (event) => events.push(event),
    join: async () => {},
    play: (filePath) => {
      played.push(filePath);
      return new Promise<void>((resolve) => {
        endClip = resolve;
      });
    },
    stopAudio: () => endClip(),
    leave: () => {},
  };
  return { table, events, played };
}

async function until(check: () => boolean) {
  for (let i = 0; i < 300 && !check(); i++) await Bun.sleep(5);
  expect(check()).toBe(true);
}

const languageOf = (filePath: string) => CLIPS.find((clip) => clip.filePath === filePath)!.language;

test("a right guess that can't be saved still ends the round, and the game goes on", async () => {
  const { ports, saved } = fakes({ games: { saveGuess: () => Promise.reject(new Error("database down")) } });
  const games = createDiscordGames(ports);
  const { table, played } = fakeTable();
  await games.startGame(table);
  await until(() => played.length === 1);

  await expect(games.handleGuess(GUILD, table.channelId, "ana", languageOf(played[0]!))).rejects.toThrow("database down");
  await until(() => played.length === 2);
  expect(saved.guesses).toEqual([]);
  games.stopGame(GUILD);
  await until(() => !games.isGameRunning(GUILD));
  expect(saved.ended).toEqual(["1 stopped"]);
});

test("with too few clips the game is refused, nothing is saved, and the server is free again", async () => {
  const { ports, saved } = fakes({ clips: { all: async () => CLIPS.slice(0, 2) } });
  const games = createDiscordGames(ports);
  await expect(games.startGame(fakeTable().table)).rejects.toThrow("Not enough clips imported");
  expect(games.isGameRunning(GUILD)).toBe(false);
  expect(saved.games).toEqual([]);
});

test("a game that can't join voice is saved as failed, and the server is free again", async () => {
  const { ports, saved } = fakes();
  const games = createDiscordGames(ports);
  const { table } = fakeTable();
  table.join = () => Promise.reject(new Error("no voice"));
  await expect(games.startGame(table)).rejects.toThrow("no voice");
  expect(games.isGameRunning(GUILD)).toBe(false);
  expect(saved.ended).toEqual(["1 failed"]);
});

test("settings that can't be read mean the default timings, and the game still starts", async () => {
  const logged = spyOn(console, "error").mockImplementation(() => {});
  try {
    const { ports } = fakes({ settings: { load: () => Promise.reject(new Error("password=hunter2")) } });
    const games = createDiscordGames(ports);
    const { table, events } = fakeTable();
    await games.startGame(table);
    await until(() => events.some((event) => event.type === "answer-time"));
    expect(events).toContainEqual({ type: "round-starting", number: 1, total: 3, seconds: 5 });
    expect(events).toContainEqual({ type: "answer-time", seconds: 30, answersJustOpened: false });
    games.stopGame(GUILD);
    await until(() => !games.isGameRunning(GUILD));
    expect(logged.mock.calls.flat().join(" ")).not.toContain("hunter2");
  } finally {
    logged.mockRestore();
  }
});
