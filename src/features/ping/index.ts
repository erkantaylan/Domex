import { SlashCommandBuilder } from "discord.js";
import type { Feature } from "../../platform/feature";

// One simple command, just to prove the bot can hear us and answer.
export const ping: Feature = {
  name: "ping",
  commands: [
    {
      data: new SlashCommandBuilder().setName("ping").setDescription("Check that the bot is awake"),
      run: async (interaction) => {
        await interaction.reply("Pong! I'm awake.");
      },
    },
  ],
};
