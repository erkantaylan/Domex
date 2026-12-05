// Every setting the app reads from the environment, in one place. Bun loads them from .env,
// and .env.example lists them. This is the only file that reads process.env.
// It's read each time a setting is asked for, not once at startup, because the tests change
// some settings while they run.
// Error messages name a missing setting, never a value.
import { z } from "zod";

// A setting that isn't there reads as empty.
const text = z.string().default("");

// Other variables in the environment, like PATH, are left out.
const environment = z.object({
  DISCORD_TOKEN: text,
  DISCORD_CLIENT_ID: text,
  DISCORD_GUILD_ID: text,
  DISCORD_CLIENT_SECRET: text,
  DATABASE_URL: text,
  POSTGRES_PASSWORD: text,
  PUBLIC_URL: text,
  ADMIN_USERNAME: text,
  ADMIN_PASSWORD: text,
  // Where the web server listens. Only this computer, unless HOST says otherwise.
  HOST: z.string().default("127.0.0.1"),
});

type Environment = z.infer<typeof environment>;
type Setting = keyof Environment;

// Settings that must never show up in the log. redact() in logs.ts hides their values.
const SECRET_SETTINGS: Setting[] = ["DISCORD_TOKEN", "DISCORD_CLIENT_SECRET", "ADMIN_PASSWORD", "POSTGRES_PASSWORD", "DATABASE_URL"];

function readEnvironment() {
  return environment.parse(process.env);
}

// Stops with one clear error that lists every missing setting by name.
function requireAll<const T extends Setting>(names: T[]): Pick<Environment, T> {
  const settings = readEnvironment();
  const missing = names.filter((name) => !settings[name]);
  if (missing.length > 0) {
    throw new Error(`Missing in .env: ${missing.join(", ")}. See .env.example for the list.`);
  }
  return settings;
}

// Needed by anything that touches the database.
export function databaseUrl() {
  return requireAll(["DATABASE_URL"]).DATABASE_URL;
}

// Needed to log the bot in and register its commands.
export function botSettings() {
  const values = requireAll(["DISCORD_TOKEN", "DISCORD_CLIENT_ID", "DISCORD_GUILD_ID"]);
  return { token: values.DISCORD_TOKEN, clientId: values.DISCORD_CLIENT_ID, guildId: values.DISCORD_GUILD_ID };
}

// Discord login for players. Optional: empty values switch player login off.
export function playerLoginSettings() {
  const settings = readEnvironment();
  return { clientId: settings.DISCORD_CLIENT_ID, clientSecret: settings.DISCORD_CLIENT_SECRET, publicUrl: settings.PUBLIC_URL };
}

// The dashboard admin. Optional: empty values keep the dashboard locked.
export function adminLoginSettings() {
  const settings = readEnvironment();
  return { username: settings.ADMIN_USERNAME, password: settings.ADMIN_PASSWORD };
}

// Where the web server listens.
export function webHost() {
  return readEnvironment().HOST;
}

// The values of the secret settings that are set, for redact() to hide.
export function secretValues() {
  const settings = readEnvironment();
  return SECRET_SETTINGS.map((name) => settings[name]).filter((value) => value !== "");
}
