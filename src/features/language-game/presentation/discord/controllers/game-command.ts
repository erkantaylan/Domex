// /game start and /game stop. Checks the player's voice channel, claims voice, and hands the game a table
// made of Discord and voice calls, so the game itself never touches Discord.
import { ChannelType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { Command } from "../../../../../platform/feature";
import { claimVoice } from "../../../../../platform/voice/owner";
import { joinVoice, leaveVoice, playFile, stopAudio } from "../../../../../platform/voice/voice";
import type { DiscordGames } from "../../../application/discord-game";
import { postEasyRound } from "../views/easy-round";
import { gameMessage } from "../views/game-messages";

async function handleGameCommand({ isGameRunning, startGame, stopGame }: DiscordGames, interaction: ChatInputCommandInteraction<"cached">) {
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

  // Only one feature may use voice at a time. The game holds it from now until it has left voice.
  const release = claimVoice(guild.id, "language-game");
  if (!release) {
    await interaction.reply({ content: "I'm busy in voice right now. Try again in a moment.", flags: MessageFlags.Ephemeral });
    return;
  }

  let started = false;
  try {
    // Joining voice can take longer than Discord's 3 seconds to answer a command.
    await interaction.deferReply();
    try {
      await startGame({
        guildId: guild.id,
        channelId: channel.id,
        startedBy: interaction.user.id,
        tell: (event) => channel.send({ content: gameMessage(event), allowedMentions: { parse: [] } }),
        join: () => joinVoice(guild, channel.id),
        play: (filePath) => playFile(guild, filePath),
        stopAudio,
        // The game always leaves when it ends, however it ends, so that's when voice is free again.
        leave: () => {
          try {
            leaveVoice(guild);
          } finally {
            release();
          }
        },
        // Only an easy game has this part of the table.
        ...(easy && {
          easy: {
            players,
            inVoice: (userId) => guild.voiceStates.cache.get(userId)?.channelId === channel.id,
            showOptions: (roundId, options, total) => postEasyRound(channel, roundId, options, total),
          },
        }),
      });
      started = true;
      await interaction.editReply(
        easy
          ? `Easy game on! Listen in <#${channel.id}> and pick from the buttons in its chat.`
          : `Game on! Listen in <#${channel.id}> and type your answers in its chat.`,
      );
    } catch (error) {
      console.error("Couldn't start a game:", error);
      await interaction.editReply("I couldn't start the game.");
    }
  } finally {
    // A game that never started never leaves, so give voice back here.
    if (!started) release();
  }
}

const commandData = new SlashCommandBuilder()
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
  .addSubcommand((sub) => sub.setName("stop").setDescription("Stop the current game"));

// The command, given the running games. index.ts makes those once, with the database behind them.
export function gameCommand(games: DiscordGames): Command {
  return { data: commandData, run: (interaction) => handleGameCommand(games, interaction) };
}
