// The Quit button: the player ends their own game early, as "stopped". Quitting a game that's
// already over changes nothing. Answers null: the page goes back to its start screen.
import type { SoloGamePorts } from "../ports";
import { findOwnGame } from "./solo-steps";

export async function quitSoloGame(ports: SoloGamePorts, gameId: number, userId: string) {
  await findOwnGame(ports, gameId, userId);
  await ports.games.stopIfRunning(gameId, userId, ports.clock());
  return null;
}
