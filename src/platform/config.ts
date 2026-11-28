// Every setting the app reads from the environment, in one place. Bun loads them from .env,
// and .env.example lists them. Each value is read when it's asked for, not once at startup,
// because the tests change some settings while they run.
// Error messages name a missing setting, never a value.

const SETTINGS = [
  "DISCORD_TOKEN",
  "DISCORD_CLIENT_ID",
  "DISCORD_GUILD_ID",
  "DISCORD_CLIENT_SECRET",
  "DATABASE_URL",
  "POSTGRES_PASSWORD",
  "PUBLIC_URL",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD",
  "HOST",
] as const;

type Setting = (typeof SETTINGS)[number];

// Settings that must never show up in the log. redact() in logs.ts hides their values.
const SECRET_SETTINGS: Setting[] = ["DISCORD_TOKEN", "DISCORD_CLIENT_SECRET", "ADMIN_PASSWORD", "POSTGRES_PASSWORD", "DATABASE_URL"];

function read(name: Setting) {
  return process.env[name] ?? "";
}

// Stops with one clear error that lists every missing setting by name.
function requireAll<const T extends Setting>(names: T[]): Record<T, string> {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing in .env: ${missing.join(", ")}. See .env.example for the list.`);
  }
  return Object.fromEntries(names.map((name) => [name, read(name)])) as Record<T, string>;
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
  return { clientId: read("DISCORD_CLIENT_ID"), clientSecret: read("DISCORD_CLIENT_SECRET"), publicUrl: read("PUBLIC_URL") };
}

// The dashboard admin. Optional: empty values keep the dashboard locked.
export function adminLoginSettings() {
  return { username: read("ADMIN_USERNAME"), password: read("ADMIN_PASSWORD") };
}

// Where the web server listens. Only this computer, unless HOST says otherwise.
export function webHost() {
  return process.env.HOST ?? "127.0.0.1";
}

// The values of the secret settings that are set, for redact() to hide.
export function secretValues() {
  return SECRET_SETTINGS.map(read).filter((value) => value !== "");
}
