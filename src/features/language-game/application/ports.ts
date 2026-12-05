// The ports: what the game's steps need from the outside world, written as types. The steps in this
// folder only ever call these. infrastructure/ fills them in with Postgres and files, tests fill them in
// with small fakes, and index.ts decides which is used.
import type { Clip } from "../domain/picking";
import type { SoloGame } from "../domain/solo-game";

// What time it is. Tests pass their own, so a timeout needs no real waiting.
export type Clock = () => Date;

// The imported clips.
export type ClipRepository = {
  // Every clip, with its language.
  all: () => Promise<Clip[]>;
  // The names of the languages that have at least one clip.
  languagesWithClips: () => Promise<string[]>;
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
export type SoloGamePorts = { games: SoloGameRepository; clips: ClipRepository; clock: Clock };
