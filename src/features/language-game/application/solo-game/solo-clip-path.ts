// Where the clip of one of the player's own rounds is, for the audio route.
import { clipPathOf } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { findOwnGame } from "./solo-steps";

export async function soloClipPath(ports: SoloGamePorts, gameId: number, userId: string, number: number) {
  return clipPathOf(await findOwnGame(ports, gameId, userId), number);
}
