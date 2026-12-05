// The language game's card, what it plugs into the platform, and its wiring: the one place that picks
// the real adapters (Postgres, files, the real clock) and hands them to the game's steps and controllers.
// It's also the feature's only public door: anything outside this folder imports only this file.
import type { Feature } from "../../platform/feature";
import { createDiscordGames } from "./application/discord-game";
import type { DiscordGamePorts, SoloGamePorts } from "./application/ports";
import { countClips } from "./application/clips";
import { clipFiles } from "./infrastructure/clip-files";
import { clipRepository } from "./infrastructure/clip-repository";
import { discordGameRepository } from "./infrastructure/discord-game-repository";
import { historyRepository } from "./infrastructure/history-repository";
import { settingsRepository } from "./infrastructure/settings-repository";
import { soloGameRepository } from "./infrastructure/solo-game-repository";
import { easyButtons } from "./presentation/discord/controllers/easy-buttons";
import { gameCommand } from "./presentation/discord/controllers/game-command";
import { onGuessMessage } from "./presentation/discord/controllers/guesses";
import { clipRoutes } from "./presentation/web/controllers/clips";
import { historyRoutes } from "./presentation/web/controllers/history";
import { languageRoutes } from "./presentation/web/controllers/languages";
import { playRoutes } from "./presentation/web/controllers/play";
import { settingsRoutes } from "./presentation/web/controllers/settings";
import { clipsSection } from "./presentation/web/views/sections/clips";
import { timingsSection } from "./presentation/web/views/sections/timings";

// The wiring. Tests make their own, with fakes or with the same repositories.
const soloGamePorts: SoloGamePorts = { games: soloGameRepository, clips: clipRepository, clock: () => new Date() };
const discordGamePorts: DiscordGamePorts = { games: discordGameRepository, clips: clipRepository, settings: settingsRepository };
// The Discord games running right now, one per server, shared by the command, the guesses and the buttons.
const discordGames = createDiscordGames(discordGamePorts);

export const languageGame: Feature = {
  name: "language-game",
  commands: [gameCommand(discordGames)],
  // Easy rounds' buttons have ids like "easy:12:3".
  buttons: [easyButtons(discordGames)],
  // Typed guesses in normal mode.
  onMessage: onGuessMessage(discordGames),
  // playRoutes: the solo game on the website, /play.
  routes: [
    ...settingsRoutes(settingsRepository),
    ...clipRoutes({ clips: clipRepository, files: clipFiles }),
    ...historyRoutes(historyRepository),
    ...languageRoutes,
    ...playRoutes(soloGamePorts),
  ],
  // The timings form and the clip upload on the dashboard.
  sections: [timingsSection, clipsSection],
  // The clip count shown above the dashboard's log.
  stats: () => countClips(clipRepository),
  // A restart loses the games in memory, so close the ones still marked as running.
  onStart: discordGames.closeLeftoverGames,
};
