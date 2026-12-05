// The Next button: hands out the next clip once the current one is over.
import { nextRoundNumber, soloStateOf, usedLanguages } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { addRound, loadOwnGame } from "./solo-steps";

export async function nextSoloRound(ports: SoloGamePorts, gameId: number, userId: string) {
  const now = ports.clock();
  const game = await loadOwnGame(ports, gameId, userId, now);
  const number = nextRoundNumber(soloStateOf(game, now));
  await addRound(ports, gameId, number, usedLanguages(game), now);
  return soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}
