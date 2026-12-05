// Everything the game says: the lines in the game's channel, the reaction on a typed guess, and the
// private reply to an easy-mode pick. The game only hands over what happened; the words are chosen here.
import type { GameEvent, PickResult } from "../../../domain/discord-game";

export const NOT_A_PLAYER = "Only players who were in voice when the game started can answer.";

const mention = (userId: string) => `<@${userId}>`;

// One line in the game's channel.
export function gameMessage(event: GameEvent): string {
  switch (event.type) {
    case "game-starting":
      return event.easy
        ? `Language Jungle, easy mode! ${event.clips} clips are coming. Pick the language with the buttons.`
        : `Language Jungle! ${event.clips} clips are coming. Type the language here in this chat.`;
    case "round-starting": {
      const { number, total, seconds } = event;
      return seconds === 0
        ? `Round ${number} of ${total}!`
        : `Round ${number} of ${total} starts in ${seconds} ${seconds === 1 ? "second" : "seconds"}...`;
    }
    case "listen":
      return event.answersOpen ? "Listen!" : "Listen! Answers open when the clip ends.";
    case "answer-time":
      return `${event.answersJustOpened ? "Answers are open! " : ""}${event.seconds} seconds left to answer!`;
    case "guess-right":
      return `${mention(event.userId)} got it! It was ${event.language}.`;
    case "time-up":
      return `Time's up! It was ${event.language}.`;
    case "easy-round-over": {
      const opening = event.everyonePicked ? "Everyone picked!" : "Time's up!";
      const who = event.winners.length === 0 ? "Nobody got it." : `${event.winners.map(mention).join(", ")} got it!`;
      return `${opening} It was ${event.language}. ${who}`;
    }
    case "game-stopped":
      return "Game stopped.";
    case "game-over": {
      const scoreboard =
        event.scores.length === 0
          ? "Nobody got one right this time."
          : event.scores.map(({ userId, score }) => `${mention(userId)}: ${score}`).join(", ");
      return `Game over! ${event.easy ? "Easy mode. " : ""}${scoreboard}`;
    }
    case "game-failed":
      return "Something went wrong, so the game has ended.";
  }
}

// The emoji put on a typed guess that counted.
export function guessReaction(correct: boolean) {
  return correct ? "✅" : "❌";
}

// The private reply to the player who clicked an easy round's button.
export function pickReply(pick: PickResult): string {
  switch (pick.result) {
    case "round-over":
      return "This round is over.";
    case "not-a-player":
      return NOT_A_PLAYER;
    case "already-picked":
      return "You already picked.";
    case "picked":
      return `You picked ${pick.option}.`;
  }
}
