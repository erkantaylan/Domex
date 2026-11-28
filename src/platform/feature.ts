// The card each feature hands the platform. The platform only talks to a feature through this card,
// never by importing it: main.ts collects the cards and passes them in.
import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  Message,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";

// A slash command. `data` is a SlashCommandBuilder, with or without subcommands.
export type Command = {
  data: { readonly name: string; toJSON: () => RESTPostAPIChatInputApplicationCommandsJSONBody };
  run: (interaction: ChatInputCommandInteraction<"cached">) => Promise<void>;
};

// Buttons whose customId starts with `prefix:`, like "easy:12:3".
export type Button = {
  prefix: string;
  run: (interaction: ButtonInteraction<"cached">) => Promise<void>;
};

// Who may call a web route. The platform's web server checks it before calling `handle`.
export type Who = "anyone" | "player" | "admin" | "admin-or-token";

export type Route = {
  method: "GET" | "POST";
  path: string;
  who: Who;
  handle: (request: Request) => Promise<Response> | Response;
};

// One part of the dashboard: a title, some HTML and a small script, still plain strings.
export type DashboardSection = {
  title: string;
  html: string;
  script?: string;
};

export type Feature = {
  name: string;
  commands?: Command[];
  buttons?: Button[];
  // Having one means "I want chat messages". Bots and DMs are already filtered out.
  onMessage?: (message: Message) => void;
  routes?: Route[];
  sections?: DashboardSection[];
  // Runs after migrations, before the bot logs in.
  onStart?: () => Promise<void>;
};
