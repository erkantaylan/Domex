// The real BotActions, done with discord.js on the bot's one server.
import type { Guild } from "discord.js";
import type { BotActions } from "../bot-actions";
import { currentVoiceChannelId, joinVoice, leaveVoice, listVoiceChannels, playRandomClip } from "../voice/voice";
import { voiceOwner } from "../voice/owner";

export function discordBotActions(guild: Guild): BotActions {
  // The page's voice buttons do nothing while a feature holds voice, like a game, so they can't break it.
  function checkVoiceFree() {
    const owner = voiceOwner(guild.id);
    if (owner) throw new Error(`Voice is in use by ${owner}`);
  }

  return {
    // Only the channels where the bot is allowed to write.
    async listChannels() {
      const me = guild.members.me ?? (await guild.members.fetchMe());
      return [...guild.channels.cache.values()]
        .filter(
          (channel) =>
            channel.isTextBased() && !channel.isThread() && channel.permissionsFor(me).has(["ViewChannel", "SendMessages"]),
        )
        .map((channel) => ({ id: channel.id, name: channel.name }));
    },
    async send(channelId, text) {
      const channel = await guild.channels.fetch(channelId);
      if (!channel?.isTextBased()) throw new Error("Not a text channel");
      // No pings: text like @everyone stays plain text.
      await channel.send({ content: text, allowedMentions: { parse: [] } });
    },
    listVoiceChannels: () => listVoiceChannels(guild),
    currentVoiceChannelId: () => currentVoiceChannelId(guild),
    joinVoice: async (channelId) => {
      checkVoiceFree();
      await joinVoice(guild, channelId);
    },
    leaveVoice: () => {
      if (!voiceOwner(guild.id)) leaveVoice(guild);
    },
    playClip: async () => {
      checkVoiceFree();
      await playRandomClip(guild);
    },
  };
}
