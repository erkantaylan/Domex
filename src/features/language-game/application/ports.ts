// The ports: what the game's steps need from the outside world, written as types. The steps in this
// folder only ever call these. infrastructure/ fills them in with Postgres and files, tests fill them in
// with small fakes, and index.ts decides which is used.
import type { GameEvent } from "../domain/discord-game";
import type { GameStatus } from "../domain/game-status";
import type { OwnGuess, PlayedGame, PlayedRound } from "../domain/history";
import type { Clip } from "../domain/picking";
import type { GameSettings } from "../domain/settings";
import type { SoloGame } from "../domain/solo-game";

// What time it is. Tests pass their own, so a timeout needs no real waiting.
export type Clock = () => Date;

// The imported clips: which file is which language.
export type ClipRepository = {
  // Every clip, with its language.
  all: () => Promise<Clip[]>;
  // The names of the languages that have at least one clip.
  languagesWithClips: () => Promise<string[]>;
  // Where every clip's file is.
  paths: () => Promise<string[]>;
  // How many languages and clips there are.
  count: () => Promise<{ languages: number; clips: number }>;
  // Records a clip's file under its language, adding the language if it's new. A clip already
  // recorded is left as it is.
  record: (language: string, filePath: string) => Promise<void>;
};

// The part of the clips the games use: what to pick a round's clip and buttons from.
export type ClipPicker = Pick<ClipRepository, "all" | "languagesWithClips">;

// The clips' audio files.
export type ClipFiles = {
  // Saves the file under its language and gives back where it is. A file only gets its real name
  // once it's complete, so a dropped upload can't leave half a clip.
  save: (language: string, fileName: string, bytes: Uint8Array) => Promise<string>;
};

// A player's past games, for "My games".
export type HistoryRepository = {
  // The games that aren't running with at least one guess by the player.
  gamesGuessedIn: (userId: string) => Promise<PlayedGame[]>;
  // The player's finished web solo games, even with no guess at all.
  finishedSoloGames: (userId: string) => Promise<PlayedGame[]>;
  // Every round of these games, by number.
  roundsOf: (gameIds: number[]) => Promise<PlayedRound[]>;
  // The player's own guesses in these rounds, in the order they were made.
  guessesBy: (userId: string, roundIds: number[]) => Promise<OwnGuess[]>;
};

// The game timings saved from the dashboard.
export type SettingsRepository = {
  // What was saved, as it was saved, or null when nothing has been saved yet.
  load: () => Promise<GameSettings | null>;
  save: (settings: GameSettings) => Promise<void>;
};

// A round about to be handed out in a solo game. Its 30 seconds start at startedAt.
export type NewSoloRound = { number: number; clipId: number; options: string[]; startedAt: Date };

// What closing a solo round saves: when it ended, the player's guess if there is one, and
// whether it ends the game too.
export type SoloRoundClose = {
  gameId: number;
  roundId: number;
  endedAt: Date;
  guess: { userId: string; text: string; correct: boolean } | null;
  finishesGame: boolean;
};

// The web solo games. Several players and several tabs can send requests at the same moment, so the
// methods that change a game each do it in one step that can't be split: two requests can never both
// close the same round, or both add round 3.
export type SoloGameRepository = {
  // One of the player's own web games, with its rounds and the player's guesses. Null when there's no
  // such game, or it's someone else's.
  load: (gameId: number, userId: string) => Promise<SoloGame | null>;
  // The id of the player's newest web game that's still running.
  latestRunning: (userId: string) => Promise<number | null>;
  create: (userId: string, startedAt: Date) => Promise<number>;
  markFailed: (gameId: number, at: Date) => Promise<void>;
  // Adds the round, unless the game already has one with that number: if two requests race, the first wins.
  addRoundUnlessTaken: (gameId: number, round: NewSoloRound) => Promise<void>;
  // Ends the round if it's still open, saves the guess and, after the last round, finishes the game.
  // Says false, and changes nothing, when the round had already ended.
  closeRoundOnce: (close: SoloRoundClose) => Promise<boolean>;
  // Stops all of the player's running web games and ends their open rounds. Says how many it stopped.
  stopAllRunning: (userId: string, at: Date) => Promise<number>;
  // The same for one game, and only while it's still running. A game that's already over is left alone.
  stopIfRunning: (gameId: number, userId: string, at: Date) => Promise<number>;
};

// What the solo game's steps are given.
export type SoloGamePorts = { games: SoloGameRepository; clips: ClipPicker; clock: Clock };

// The Discord games, saved as they're played. Their rules and timers run in memory, in discord-game.ts.
export type DiscordGameRepository = {
  create: (game: { guildId: string; channelId: string; startedBy: string; difficulty: "easy" | "normal" }) => Promise<number>;
  // Saves how the game ended, and when: now.
  end: (gameId: number, status: Exclude<GameStatus, "running">) => Promise<void>;
  // options are the easy round's 5 buttons in the order shown, null in normal mode. Gives the round's id.
  addRound: (round: { gameId: number; clipId: number; number: number; options: string[] | null }) => Promise<number>;
  // Saves that the round has ended, now.
  endRound: (roundId: number) => Promise<void>;
  saveGuess: (guess: { roundId: number; userId: string; text: string; correct: boolean }) => Promise<void>;
  // After a restart: marks the Discord games still saved as running as failed, in one statement.
  // Web solo games are left alone: they keep their state in the database and go on.
  failLeftoverGames: () => Promise<void>;
};

// What the Discord game's steps are given.
export type DiscordGamePorts = { games: DiscordGameRepository; clips: ClipPicker; settings: SettingsRepository };

// An easy round's message, once its buttons are posted.
export type EasyRoundView = {
  // Shows how many players have picked, like "4/6 picked".
  showPicked: (picked: number, total: number) => Promise<unknown>;
  // Switches the buttons off and shows the right answer.
  close: (rightIndex: number) => Promise<unknown>;
};

// What easy mode needs from Discord on top of the table. A game with this is an easy game.
export type EasyTable = {
  // Fixed when the game starts: the people in the voice channel, not counting bots.
  players: string[];
  // Whether the player is in the game's voice channel right now.
  inVoice: (userId: string) => boolean;
  // Posts the round's buttons, one per option, in this order.
  showOptions: (roundId: number, options: string[], total: number) => Promise<EasyRoundView>;
};

// What one game needs from Discord and voice: a port handed over with each game, not once in index.ts,
// because it belongs to one channel. presentation/discord/controllers/game-command.ts builds it, and
// tests build one without Discord.
export type GameTable = {
  guildId: string;
  channelId: string;
  startedBy: string;
  // Tells the game's channel what happened.
  tell: (event: GameEvent) => Promise<unknown>;
  join: () => Promise<void>;
  // Resolves when the clip has finished or been stopped.
  play: (filePath: string) => Promise<void>;
  stopAudio: () => void;
  leave: () => void;
  answerWindowMs?: number;
  countdownMs?: number;
  easy?: EasyTable;
};
