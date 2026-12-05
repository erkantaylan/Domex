// The language game's card: what it plugs into the platform.
import type { Feature } from "../../platform/feature";
import { easyButtons } from "./discord/controllers/easy-buttons";
import { gameCommand } from "./discord/controllers/game-command";
import { onGuessMessage } from "./discord/controllers/guesses";
import { countClips } from "./models/clips";
import { closeLeftoverGames } from "./models/game";
import { clipRoutes } from "./web/controllers/clips";
import { historyRoutes } from "./web/controllers/history";
import { languageRoutes } from "./web/controllers/languages";
import { playRoutes } from "./web/controllers/play";
import { settingsRoutes } from "./web/controllers/settings";
import { clipsSection } from "./web/views/sections/clips";
import { timingsSection } from "./web/views/sections/timings";

export const languageGame: Feature = {
  name: "language-game",
  commands: [gameCommand],
  // Easy rounds' buttons have ids like "easy:12:3".
  buttons: [easyButtons],
  // Typed guesses in normal mode.
  onMessage: onGuessMessage,
  // playRoutes: the solo game on the website, /play.
  routes: [...settingsRoutes, ...clipRoutes, ...historyRoutes, ...languageRoutes, ...playRoutes],
  // The timings form and the clip upload on the dashboard.
  sections: [timingsSection, clipsSection],
  // The clip count shown above the dashboard's log.
  stats: countClips,
  // A restart loses the games in memory, so close the ones still marked as running.
  onStart: closeLeftoverGames,
};
