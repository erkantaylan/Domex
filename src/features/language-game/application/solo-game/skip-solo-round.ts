// Ends the clip with no answer, which counts as wrong: the time ran out on the page, or the clip
// wouldn't load and the player skipped it. Asking again for a clip that's already over changes nothing.
import { isLastRound, playableRound, skipEndOf, soloStateOf } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { findOwnGame, loadOwnGame } from "./solo-steps";

export async function skipSoloRound(ports: SoloGamePorts, gameId: number, userId: string, number: number) {
  const now = ports.clock();
  const round = playableRound(await findOwnGame(ports, gameId, userId), number);
  if (!round.endedAt) {
    await ports.games.closeRoundOnce({ gameId, roundId: round.id, endedAt: skipEndOf(round, now), guess: null, finishesGame: isLastRound(round) });
  }
  return soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}
