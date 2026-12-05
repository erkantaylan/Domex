// A click on an easy round's button. The answer goes only to the player who clicked.
import { MessageFlags, type ButtonInteraction } from "discord.js";
import type { Button } from "../../../../../platform/feature";
import { handleEasyPick } from "../../../models/game";
import { parseEasyButtonId } from "../views/easy-round";
import { pickReply } from "../views/game-messages";

async function handleEasyButton(interaction: ButtonInteraction<"cached">) {
  const pick = parseEasyButtonId(interaction.customId);
  if (!pick) return;
  let reply: string;
  try {
    reply = pickReply(await handleEasyPick(interaction.guildId, pick.roundId, pick.index, interaction.user.id));
  } catch (error) {
    console.error("Couldn't handle a pick:", error);
    reply = "Something went wrong with your pick.";
  }
  await interaction.reply({ content: reply, flags: MessageFlags.Ephemeral });
}

export const easyButtons: Button = { prefix: "easy", run: handleEasyButton };
