// Starts the platform and plugs in each feature.
import { Events } from "discord.js";
import { runMigrations } from "./platform/db";
import { botSettings } from "./platform/config";
import { captureLogs } from "./platform/logs/logs";
import type { Feature } from "./platform/feature";
import { createRegistry } from "./platform/discord/registry";
import { createClient, loadRecentChat } from "./platform/discord/client";
import { discordBotActions } from "./platform/discord/bot-actions";
import { startWebServer } from "./platform/web/server";
import { ping } from "./features/ping";
import { languageGame } from "./features/language-game";

captureLogs();

const bot = botSettings();

// Every feature the bot runs. Switching one off is removing it from this list.
const features: Feature[] = [ping, languageGame];

// Checks for clashing commands and button prefixes before anything else starts.
const registry = createRegistry(features);

// Order matters: migrations, then each feature's start-up, then Discord and the web page.
await runMigrations();
for (const feature of features) await feature.onStart?.();

await registry.registerCommands(bot);

const client = createClient();
registry.listen(client);

client.once(Events.ClientReady, async (ready) => {
  console.log(`Online as ${ready.user.tag}`);
  const guild = await ready.guilds.fetch(bot.guildId);
  startWebServer(3100, discordBotActions(guild), features);
  await loadRecentChat(guild);
});

await client.login(bot.token);
