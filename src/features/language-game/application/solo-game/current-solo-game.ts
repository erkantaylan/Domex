// Looking at a game: the page asks for this when it opens or reloads.
import { soloStateOf } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { loadOwnGame } from "./solo-steps";

// The player's unfinished web game, if there is one.
export async function currentSoloGame(ports: SoloGamePorts, userId: string) {
  const now = ports.clock();
  const gameId = await ports.games.latestRunning(userId);
  return gameId === null ? null : soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}

// Any of the player's own web games, finished ones too.
export async function soloGame(ports: SoloGamePorts, gameId: number, userId: string) {
  const now = ports.clock();
  return soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}
