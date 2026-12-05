// The Start button: a new game stops the player's unfinished one, then hands out the first clip.
import { enoughLanguagesToStart, SoloGameError, soloStateOf } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { addRound, loadOwnGame } from "./solo-steps";

export async function startSoloGame(ports: SoloGamePorts, userId: string) {
  const { games, clips } = ports;
  if (!enoughLanguagesToStart((await clips.languagesWithClips()).length)) throw new SoloGameError("not-enough-clips");

  const now = ports.clock();
  await games.stopAllRunning(userId, now);
  const gameId = await games.create(userId, now);
  try {
    await addRound(ports, gameId, 1, new Set(), now);
  } catch (error) {
    await games.markFailed(gameId, now);
    throw error;
  }
  return soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}
