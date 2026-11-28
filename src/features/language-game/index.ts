// The language game's card: what it plugs into the platform.
import type { Feature } from "../../platform/feature";
import { easyButtons } from "./discord/controllers/easy-buttons";
import { gameCommand } from "./discord/controllers/game-command";
import { onGuessMessage } from "./discord/controllers/guesses";
import { closeLeftoverGames } from "./models/game";

export const languageGame: Feature = {
  name: "language-game",
  commands: [gameCommand],
  // Easy rounds' buttons have ids like "easy:12:3".
  buttons: [easyButtons],
  // Typed guesses in normal mode.
  onMessage: onGuessMessage,
  // A restart loses the games in memory, so close the ones still marked as running.
  onStart: closeLeftoverGames,
};
