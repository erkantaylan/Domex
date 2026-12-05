// The language game's card: what it plugs into the platform.
import type { Feature } from "../../platform/feature";
import { easyButtons } from "./presentation/discord/controllers/easy-buttons";
import { gameCommand } from "./presentation/discord/controllers/game-command";
import { onGuessMessage } from "./presentation/discord/controllers/guesses";
import { clipRepository } from "./infrastructure/clip-repository";
import { soloGameRepository } from "./infrastructure/solo-game-repository";
import { countClips } from "./models/clips";
import { closeLeftoverGames } from "./models/game";
import { clipRoutes } from "./presentation/web/controllers/clips";
import { historyRoutes } from "./presentation/web/controllers/history";
import { languageRoutes } from "./presentation/web/controllers/languages";
import { playRoutes } from "./presentation/web/controllers/play";
import { settingsRoutes } from "./presentation/web/controllers/settings";
import { clipsSection } from "./presentation/web/views/sections/clips";
import { timingsSection } from "./presentation/web/views/sections/timings";

// The wiring: the web solo game's steps get Postgres and the real clock.
const soloGamePorts = { games: soloGameRepository, clips: clipRepository, clock: () => new Date() };

export const languageGame: Feature = {
  name: "language-game",
  commands: [gameCommand],
  // Easy rounds' buttons have ids like "easy:12:3".
  buttons: [easyButtons],
  // Typed guesses in normal mode.
  onMessage: onGuessMessage,
  // playRoutes: the solo game on the website, /play.
  routes: [...settingsRoutes, ...clipRoutes, ...historyRoutes, ...languageRoutes, ...playRoutes(soloGamePorts)],
  // The timings form and the clip upload on the dashboard.
  sections: [timingsSection, clipsSection],
  // The clip count shown above the dashboard's log.
  stats: countClips,
  // A restart loses the games in memory, so close the ones still marked as running.
  onStart: closeLeftoverGames,
};
