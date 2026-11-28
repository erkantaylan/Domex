// A chat message might be a guess. The game decides whether it counts.
import type { Message } from "discord.js";
import { handleGuess } from "../../models/game";

export function onGuessMessage(message: Message) {
  const react = (emoji: string) => message.react(emoji);
  handleGuess(message.guildId!, message.channelId, message.author.id, message.content, react).catch((error) =>
    console.error("Couldn't handle a guess:", error),
  );
}
