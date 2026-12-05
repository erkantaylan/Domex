// The player's one guess for a clip, checked here on the server against the round's own buttons.
import { checkAnswer, deadlineOf, isLastRound, playableRound, SoloGameError, soloStateOf } from "../../domain/solo-game";
import type { SoloGamePorts } from "../ports";
import { findOwnGame, loadOwnGame } from "./solo-steps";

export async function answerSoloRound(ports: SoloGamePorts, gameId: number, userId: string, number: number, option: string) {
  const now = ports.clock();
  // As saved: a clip whose time ran out must still look open here, so the answer is "too-late".
  const round = playableRound(await findOwnGame(ports, gameId, userId), number);
  const answer = checkAnswer(round, option, now);
  const finishesGame = isLastRound(round);
  if (answer.late) {
    // Too late counts as no answer: the round ends at its deadline, as wrong.
    await ports.games.closeRoundOnce({ gameId, roundId: round.id, endedAt: new Date(deadlineOf(round)), guess: null, finishesGame });
    throw new SoloGameError("too-late");
  }
  const guess = { userId, text: option, correct: answer.correct };
  // Another request may have ended the round a moment ago. Then this one changes nothing.
  if (!(await ports.games.closeRoundOnce({ gameId, roundId: round.id, endedAt: now, guess, finishesGame }))) {
    throw new SoloGameError("already-answered");
  }
  return soloStateOf(await loadOwnGame(ports, gameId, userId, now), now);
}
