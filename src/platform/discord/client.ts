// The bot's connection to Discord: which events it asks for, and the chat history it loads at startup.
import { Client, GatewayIntentBits, type Guild } from "discord.js";
import { logChatMessage } from "./registry";

export function createClient() {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildVoiceStates,
    ],
  });
}

// Fills the testing page with recent messages from each channel the bot can read.
export async function loadRecentChat(guild: Guild) {
  const channels = await guild.channels.fetch();
  let skipped = 0;
  for (const channel of channels.values()) {
    if (!channel?.isTextBased()) continue;
    try {
      const recent = await channel.messages.fetch({ limit: 50 });
      recent.forEach(logChatMessage);
    } catch {
      skipped++;
    }
  }
  console.log(`History loaded. Channels skipped: ${skipped}`);
}
