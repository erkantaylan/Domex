// The switchboard between Discord and the features. It knows which feature owns which slash command
// and which button prefix, and which features want chat messages. It knows no game rules.
import { Events, REST, Routes, type Client, type Interaction, type Message } from "discord.js";
import type { Button, Command, Feature } from "../feature";
import { addChatLine } from "../logs/chat-log";

export type Registry = ReturnType<typeof createRegistry>;

// The part of a button's customId before the first colon: "easy:12:3" belongs to "easy".
export function buttonPrefix(customId: string) {
  const colon = customId.indexOf(":");
  return colon === -1 ? customId : customId.slice(0, colon);
}

// Builds the tables once at startup. Two features asking for the same command name or
// button prefix stop the bot here, with a clear error, instead of clashing quietly later.
export function createRegistry(features: Feature[]) {
  const commands = new Map<string, { feature: string; command: Command }>();
  const buttons = new Map<string, { feature: string; button: Button }>();

  for (const feature of features) {
    for (const command of feature.commands ?? []) {
      const name = command.data.name;
      const taken = commands.get(name);
      if (taken) throw new Error(`Two features want the command /${name}: "${taken.feature}" and "${feature.name}".`);
      commands.set(name, { feature: feature.name, command });
    }
    for (const button of feature.buttons ?? []) {
      const { prefix } = button;
      if (!prefix || prefix.includes(":")) throw new Error(`Feature "${feature.name}" has a bad button prefix: "${prefix}".`);
      const taken = buttons.get(prefix);
      if (taken) {
        throw new Error(`Two features want the button prefix "${prefix}:": "${taken.feature}" and "${feature.name}".`);
      }
      buttons.set(prefix, { feature: feature.name, button });
    }
  }
  const listeners = features.filter((feature) => feature.onMessage);

  // Every feature's commands, ready to send to Discord in one go.
  function commandData() {
    return [...commands.values()].map(({ command }) => command.data.toJSON());
  }

  // Registers on the test server only, so the commands appear right away.
  async function registerCommands(settings: { token: string; clientId: string; guildId: string }) {
    const rest = new REST().setToken(settings.token);
    await rest.put(Routes.applicationGuildCommands(settings.clientId, settings.guildId), { body: commandData() });
  }

  async function routeInteraction(interaction: Interaction) {
    if (!interaction.inCachedGuild()) return;
    if (interaction.isChatInputCommand()) {
      const entry = commands.get(interaction.commandName);
      if (!entry) return;
      await entry.command.run(interaction).catch((error) => console.error(`Command /${interaction.commandName} failed:`, error));
      return;
    }
    if (interaction.isButton()) {
      const entry = buttons.get(buttonPrefix(interaction.customId));
      if (!entry) return;
      await entry.button.run(interaction).catch((error) => console.error(`Button "${entry.button.prefix}" failed:`, error));
    }
  }

  // Every message goes into the chat log first. Then bots and DMs are skipped,
  // and the rest goes to each feature that asked for chat messages.
  function routeMessage(message: Message) {
    logChatMessage(message);
    if (!message.guildId || message.author.bot) return;
    for (const feature of listeners) {
      try {
        feature.onMessage!(message);
      } catch (error) {
        console.error(`Feature "${feature.name}" couldn't handle a message:`, error);
      }
    }
  }

  // Wires the tables to the client's events.
  function listen(client: Client) {
    client.on(Events.MessageCreate, routeMessage);
    client.on(Events.InteractionCreate, routeInteraction);
  }

  return { commandData, registerCommands, routeInteraction, routeMessage, listen };
}

// A Discord message as a plain chat line, for the testing page.
export function logChatMessage(message: Message) {
  const channel = "name" in message.channel && message.channel.name ? message.channel.name : "unknown";
  addChatLine({
    id: message.id,
    channel,
    author: message.member?.displayName ?? message.author.username,
    text: message.content || (message.attachments.size ? "[attachment]" : "[no text]"),
    time: message.createdTimestamp,
  });
}
