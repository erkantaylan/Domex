// Steps that several solo game actions share.
import { pickClips, pickOptions } from "../../domain/picking";
import { deadlineOf, isLastRound, overdueRound, SoloGameError, type SoloGame } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";

// One of the player's own games, as saved. Someone else's game, or one that doesn't exist, is "not-found".
export async function findOwnGame({ games }: SoloGamePorts, gameId: number, userId: string): Promise<SoloGame> {
  const game = await games.load(gameId, userId);
  if (!game) throw new SoloGameError("not-found");
  return game;
}

// The same, with time's effect on it saved: a clip whose time ran out with no
// answer is closed as wrong, at its deadline.
export async function loadOwnGame(ports: SoloGamePorts, gameId: number, userId: string, now: Date): Promise<SoloGame> {
  const game = await findOwnGame(ports, gameId, userId);
  const overdue = overdueRound(game, now);
  if (!overdue) return game;
  // If another request closes it first, this changes nothing. Either way, read the game again.
  await ports.games.closeRoundOnce({
    gameId,
    roundId: overdue.id,
    endedAt: new Date(deadlineOf(overdue)),
    guess: null,
    finishesGame: isLastRound(overdue),
  });
  return findOwnGame(ports, gameId, userId);
}

// Hands out the next clip: a language not used yet in this game, and 5 buttons. Its 30 seconds start now.
export async function addRound({ games, clips }: SoloGamePorts, gameId: number, number: number, used: ReadonlySet<string>, now: Date) {
  const [clip] = pickClips(await clips.all(), 1, used);
  if (!clip) throw new SoloGameError("not-enough-clips");
  const options = pickOptions(clip.language, await clips.languagesWithClips());
  await games.addRoundUnlessTaken(gameId, { number, clipId: clip.id, options, startedAt: now });
}
