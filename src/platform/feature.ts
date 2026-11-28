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
// "admin" is the dashboard login only. "admin-or-token" also lets in an agent with an admin token.
export type Who = "anyone" | "player" | "admin" | "admin-or-token";

// Who a request comes from. A token carries its name, so the log can say which one did what.
export type Admin = { by: "login" } | { by: "token"; name: string };

// A player logged in with Discord.
export type Player = { id: string; name: string };

// What the who check found out. The admin is set on admin routes, the player on player routes.
export type Caller = { admin: Admin | null; player: Player | null };

export type Route = {
  // "ANY" answers every method that has no route of its own on this path.
  method: "GET" | "POST" | "ANY";
  // The whole path, matched exactly.
  path: string;
  who: Who;
  handle: (request: Request, caller: Caller) => Promise<Response> | Response;
};

// One part of the dashboard: its HTML, heading included, its CSS and a small script, still plain strings.
// The scripts all run in one <script> on the page, so their names must not clash.
// The CSS goes into the page's one <style> after the shared base, so it should only style this section.
export type DashboardSection = {
  html: string;
  css?: string;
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
  // Numbers added to the dashboard's log answer, /api/admin/logs, like how many clips there are.
  stats?: () => Promise<Record<string, number>>;
  // Runs after migrations, before the bot logs in.
  onStart?: () => Promise<void>;
};
