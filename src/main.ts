import {
  ChannelType,
  Events,
  MessageFlags,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { runMigrations } from "./platform/db";
import { botSettings } from "./platform/config";
import { captureLogs } from "./platform/logs/logs";
import type { Feature } from "./platform/feature";
import { createRegistry } from "./platform/discord/registry";
import { createClient, loadRecentChat } from "./platform/discord/client";
import { discordBotActions } from "./platform/discord/bot-actions";
import { ping } from "./features/ping";
import { closeLeftoverGames, handleEasyPick, handleGuess, isGameRunning, startGame, stopGame } from "./game";
import { parseEasyButtonId, postEasyRound } from "./easy-buttons";
import { startChatPage } from "./chat-page";
import { joinVoice, leaveVoice, playFile, stopAudio } from "./voice";

captureLogs();

const bot = botSettings();

async function handleGameCommand(interaction: ChatInputCommandInteraction<"cached">) {
  const { guild } = interaction;

  if (interaction.options.getSubcommand() === "stop") {
    const stopped = stopGame(guild.id);
    await interaction.reply({
      content: stopped ? "Stopping the game." : "No game is running.",
      flags: stopped ? undefined : MessageFlags.Ephemeral,
    });
    return;
  }

  const channel = interaction.member.voice.channel;
  const problem = !channel
    ? "Join a voice channel first, then try again."
    : channel.type !== ChannelType.GuildVoice
      ? "Games only work in a normal voice channel."
      : !channel.permissionsFor(guild.members.me!).has(["ViewChannel", "Connect", "Speak", "SendMessages"])
        ? "I don't have permission to play and chat in that channel."
        : isGameRunning(guild.id)
          ? "A game is already running."
          : null;
  if (problem || !channel || channel.type !== ChannelType.GuildVoice) {
    await interaction.reply({ content: problem ?? "Something went wrong.", flags: MessageFlags.Ephemeral });
    return;
  }

  // Easy mode's player list is fixed now: the people in the voice channel, not counting bots.
  const easy = interaction.options.getString("difficulty") === "easy";
  const players = channel.members.filter((member) => !member.user.bot).map((member) => member.id);
  if (easy && players.length === 0) {
    await interaction.reply({ content: "Easy mode needs players in your voice channel.", flags: MessageFlags.Ephemeral });
    return;
  }

  // Joining voice can take longer than Discord's 3 seconds to answer a command.
  await interaction.deferReply();
  try {
    await startGame({
      guildId: guild.id,
      channelId: channel.id,
      startedBy: interaction.user.id,
      say: (content) => channel.send({ content, allowedMentions: { parse: [] } }),
      join: () => joinVoice(guild, channel.id),
      play: (filePath) => playFile(guild, filePath),
      stopAudio,
      leave: () => leaveVoice(guild),
      easy: easy
        ? {
            players,
            inVoice: (userId) => guild.voiceStates.cache.get(userId)?.channelId === channel.id,
            showOptions: (roundId, options, total) => postEasyRound(channel, roundId, options, total),
          }
        : undefined,
    });
    await interaction.editReply(
      easy
        ? `Easy game on! Listen in <#${channel.id}> and pick from the buttons in its chat.`
        : `Game on! Listen in <#${channel.id}> and type your answers in its chat.`,
    );
  } catch (error) {
    console.error("Couldn't start a game:", error);
    await interaction.editReply("I couldn't start the game.");
  }
}

// A click on an easy round's button. The answer goes only to the player who clicked.
async function handleEasyButton(interaction: ButtonInteraction<"cached">) {
  const pick = parseEasyButtonId(interaction.customId);
  if (!pick) return;
  let reply: string;
  try {
    reply = await handleEasyPick(interaction.guildId, pick.roundId, pick.index, interaction.user.id);
  } catch (error) {
    console.error("Couldn't handle a pick:", error);
    reply = "Something went wrong with your pick.";
  }
  await interaction.reply({ content: reply, flags: MessageFlags.Ephemeral });
}

// The game's card. It moves into features/language-game/ in the next step.
const languageGame: Feature = {
  name: "language-game",
  commands: [
    {
      data: new SlashCommandBuilder()
        .setName("game")
        .setDescription("Play Language Jungle")
        .addSubcommand((sub) =>
          sub
            .setName("start")
            .setDescription("Start a game in your voice channel")
            .addStringOption((option) =>
              option
                .setName("difficulty")
                .setDescription("Easy: pick from 5 buttons. Normal: type the language.")
                .addChoices({ name: "easy", value: "easy" }, { name: "normal", value: "normal" }),
            ),
        )
        .addSubcommand((sub) => sub.setName("stop").setDescription("Stop the current game")),
      run: handleGameCommand,
    },
  ],
  buttons: [{ prefix: "easy", run: handleEasyButton }],
  onMessage: (message) => {
    const react = (emoji: string) => message.react(emoji);
    handleGuess(message.guildId!, message.channelId, message.author.id, message.content, react).catch((error) =>
      console.error("Couldn't handle a guess:", error),
    );
  },
  onStart: closeLeftoverGames,
};

// Every feature the bot runs. Switching one off is removing it from this list.
const features: Feature[] = [ping, languageGame];

// Checks for clashing commands and button prefixes before anything else starts.
const registry = createRegistry(features);

await runMigrations();
for (const feature of features) await feature.onStart?.();

await registry.registerCommands(bot);

const client = createClient();
registry.listen(client);

client.once(Events.ClientReady, async (ready) => {
  console.log(`Online as ${ready.user.tag}`);
  const guild = await ready.guilds.fetch(bot.guildId);
  startChatPage(3100, discordBotActions(guild, () => isGameRunning(guild.id)));
  await loadRecentChat(guild);
});

await client.login(bot.token);
