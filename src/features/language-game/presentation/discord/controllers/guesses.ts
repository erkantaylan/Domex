// A chat message might be a guess. The game decides whether it counts.
import type { Message } from "discord.js";
import type { DiscordGames } from "../../../application/discord-game";
import { guessReaction } from "../views/game-messages";

export function onGuessMessage({ handleGuess }: DiscordGames) {
  return (message: Message) => {
    const react = (correct: boolean) => message.react(guessReaction(correct));
    handleGuess(message.guildId!, message.channelId, message.author.id, message.content, react).catch((error) =>
      console.error("Couldn't handle a guess:", error),
    );
  };
}
