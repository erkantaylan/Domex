// What the web pages may ask the bot to do. The web side only sees this type, never discord.js,
// so its tests can swap the bot for a fake.
export type BotActions = {
  listChannels: () => Promise<{ id: string; name: string }[]>;
  send: (channelId: string, text: string) => Promise<void>;
  listVoiceChannels: () => Promise<{ id: string; name: string }[]>;
  currentVoiceChannelId: () => string | null;
  joinVoice: (channelId: string) => Promise<void>;
  leaveVoice: () => void;
  playClip: () => Promise<void>;
};
