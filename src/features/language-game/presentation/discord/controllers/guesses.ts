// A chat message might be a guess. The game decides whether it counts.
import type { Message } from "discord.js";
import { handleGuess } from "../../../models/game";
import { guessReaction } from "../views/game-messages";

export function onGuessMessage(message: Message) {
  const react = (correct: boolean) => message.react(guessReaction(correct));
  handleGuess(message.guildId!, message.channelId, message.author.id, message.content, react).catch((error) =>
    console.error("Couldn't handle a guess:", error),
  );
}
