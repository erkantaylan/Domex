// The real BotActions, done with discord.js on the bot's one server.
import type { Guild } from "discord.js";
import type { BotActions } from "../bot-actions";
import { currentVoiceChannelId, joinVoice, leaveVoice, listVoiceChannels, playRandomClip } from "../../voice";

// `voiceBusy` says whether something else is using voice right now.
export function discordBotActions(guild: Guild, voiceBusy: () => boolean): BotActions {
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
    // The page's voice buttons do nothing during a game, so they can't break it.
    joinVoice: async (channelId) => {
      if (voiceBusy()) throw new Error("A game is running");
      await joinVoice(guild, channelId);
    },
    leaveVoice: () => {
      if (!voiceBusy()) leaveVoice(guild);
    },
    playClip: async () => {
      if (voiceBusy()) throw new Error("A game is running");
      await playRandomClip(guild);
    },
  };
}
