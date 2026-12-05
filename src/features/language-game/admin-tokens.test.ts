import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { startWebServer } from "../../platform/web/server";
import { db, runMigrations } from "../../platform/db";
import { adminTokens } from "../../platform/db/schema";
import { addLog, captureLogs, recentLogs } from "../../platform/logs/logs";
import { languageGame } from "./index";
import * as gameSettingsSteps from "./application/game-settings";
import { DEFAULT_SETTINGS, type GameSettings } from "./domain/settings";
import { settingsRepository } from "./infrastructure/settings-repository";

// The settings steps with the real database behind them, the way index.ts wires them.
const loadSettings = () => gameSettingsSteps.loadSettings(settingsRepository);
const saveSettings = (settings: GameSettings) => gameSettingsSteps.saveSettings(settingsRepository, settings);

// Admin tokens on the game's admin routes. Goes through the real server, like admin.test.ts, so the
// same-page check is part of what's tested. Making tokens and where they're refused is tested in
// platform/web/admin-tokens.test.ts.
const USERNAME = "test-token-admin";
const PASSWORD = "test-token-words";
const NAME_PREFIX = "test-token-";
const SETTINGS_URL = "/api/admin/settings";
const GOOD = { countdownSeconds: 7, answersOpen: "after", answerSeconds: 33, timerStart: "clip-end" };
const DAY_MS = 24 * 60 * 60 * 1000;

const savedEnv = { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD };
const savedConsole = { log: console.log, warn: console.warn, error: console.error };

let server: ReturnType<typeof startWebServer>;
let origin = "";
let names = 0;
let clients = 0;

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function setCredentials(username = USERNAME, password = PASSWORD) {
  process.env.ADMIN_USERNAME = username;
  process.env.ADMIN_PASSWORD = password;
}

beforeAll(async () => {
  await runMigrations();
  await saveSettings(DEFAULT_SETTINGS);
  // The bot does this at startup. It's what puts console.log lines in the dashboard's log.
  captureLogs();
  const none = async () => [];
  server = startWebServer(
    0,
    {
      listChannels: none,
      send: async () => {},
      listVoiceChannels: none,
      currentVoiceChannelId: () => null,
      joinVoice: async () => {},
      leaveVoice: () => {},
      playClip: async () => {},
    },
    [languageGame],
  );
  origin = `http://127.0.0.1:${server.port}`;
});

afterEach(() => {
  setSystemTime();
  setCredentials();
});

afterAll(async () => {
  server.stop(true);
  await db.delete(adminTokens).where(like(adminTokens.name, `${NAME_PREFIX}%`));
  await saveSettings(DEFAULT_SETTINGS);
  Object.assign(console, savedConsole);
  restoreEnv("ADMIN_USERNAME", savedEnv.username);
  restoreEnv("ADMIN_PASSWORD", savedEnv.password);
});

type Options = { method?: string; body?: unknown; cookie?: string; auth?: string; origin?: string | null };

// An agent with a token sends no Origin. The dashboard page sends its own.
function call(path: string, options: Options = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.auth !== undefined) headers.authorization = options.auth;
  const from = options.origin === undefined ? (options.auth === undefined ? origin : null) : options.origin;
  if (from) headers.origin = from;
  const body = options.body === undefined ? null : JSON.stringify(options.body);
  return fetch(origin + path, { method: options.method ?? "GET", headers, body, redirect: "manual" });
}

const withToken = (token: string, path: string, options: Options = {}) => call(path, { ...options, auth: `Bearer ${token}` });

async function logIn() {
  setCredentials();
  const response = await fetch(origin + "/dashboard/login", {
    method: "POST",
    headers: { origin, "content-type": "application/json", "cf-connecting-ip": `203.0.113.${++clients}` },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
  expect(response.status).toBe(204);
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

type Made = { id: number; name: string; expiresAt: string; token: string };

async function makeToken(cookie: string) {
  const name = `${NAME_PREFIX}${++names}`;
  const response = await call("/api/admin/tokens", { method: "POST", body: { name }, cookie });
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

type Listed = { id: number; name: string; lastUsedAt: string | null; status: string };

async function listed(cookie: string, id: number) {
  const response = await call("/api/admin/tokens", { cookie });
  expect(response.status).toBe(200);
  return ((await response.json()) as { tokens: Listed[] }).tokens.find((token) => token.id === id);
}

test("a token reads settings, logs and clips, and saves settings with no Origin, which the log records", async () => {
  const { token, name } = await makeToken(await logIn());
  for (const path of [SETTINGS_URL, "/api/admin/logs", "/api/admin/clips"]) {
    expect((await withToken(token, path)).status).toBe(200);
  }

  const saved = await withToken(token, SETTINGS_URL, { method: "POST", body: GOOD });
  expect(saved.status).toBe(200);
  expect(await loadSettings()).toEqual(GOOD as typeof DEFAULT_SETTINGS);
  expect(recentLogs().some((entry) => entry.text.includes(`"${name}" saved the game timings`))).toBe(true);
  await saveSettings(DEFAULT_SETTINGS);
});

test("unknown, malformed and empty tokens are refused, even next to a good login cookie", async () => {
  const cookie = await logIn();
  const { token } = await makeToken(cookie);
  const bad = [
    `Bearer lj_${randomBytes(32).toString("base64url")}`,
    `Bearer ${token.slice(0, -1)}`,
    `Bearer ${token}x`,
    `Bearer ${token.slice(3)}`,
    `bearer ${token}`,
    token,
    "Bearer ",
    "Bearer",
    "",
    "Basic dXNlcjpwYXNz",
  ];
  for (const auth of bad) {
    expect((await call(SETTINGS_URL, { auth })).status).toBe(401);
    expect((await call(SETTINGS_URL, { auth, cookie })).status).toBe(401);
  }

  // Another site sending the cookie with a made-up token gets nowhere and changes nothing.
  for (const auth of [`Bearer lj_${randomBytes(32).toString("base64url")}`, "Bearer x"]) {
    const crossSite = await call(SETTINGS_URL, { method: "POST", body: GOOD, cookie, auth, origin: "https://elsewhere.invalid" });
    expect(crossSite.status).toBe(401);
  }
  expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
});

test("a token stops working after 7 days", async () => {
  const start = Date.now();
  setSystemTime(start);
  const { id, token } = await makeToken(await logIn());

  setSystemTime(start + 7 * DAY_MS - 60_000);
  expect((await withToken(token, SETTINGS_URL)).status).toBe(200);
  setSystemTime(start + 7 * DAY_MS + 1000);
  expect((await withToken(token, SETTINGS_URL)).status).toBe(401);
  // The 12-hour login from the start has ended too, so log in again to see the list.
  expect((await listed(await logIn(), id))!.status).toBe("expired");
});

test("using a token marks it used, and a revoked token is refused but stays in the list", async () => {
  const cookie = await logIn();
  const { id, token } = await makeToken(cookie);
  expect((await listed(cookie, id))!.lastUsedAt).toBeNull();
  expect((await withToken(token, "/api/admin/logs")).status).toBe(200);
  expect((await listed(cookie, id))!.lastUsedAt).not.toBeNull();

  for (const body of [{ id: String(id) }, { id: 1.5 }, { id: 2 ** 40 }, {}]) {
    expect((await call("/api/admin/tokens/revoke", { method: "POST", body, cookie })).status).toBe(400);
  }
  expect((await call("/api/admin/tokens/revoke", { method: "POST", body: { id } })).status).toBe(401);
  expect((await call("/api/admin/tokens/revoke", { method: "POST", body: { id }, cookie })).status).toBe(204);
  expect((await withToken(token, SETTINGS_URL)).status).toBe(401);
  expect((await call("/api/admin/tokens/revoke", { method: "POST", body: { id }, cookie })).status).toBe(404);

  const row = await listed(cookie, id);
  expect(row!.status).toBe("revoked");
  expect(row!.name).toStartWith(NAME_PREFIX);
});

test("tokens stop working while the admin login isn't set up", async () => {
  const { token } = await makeToken(await logIn());
  for (const [username, password] of [
    ["", ""],
    ["", PASSWORD],
    [USERNAME, ""],
  ]) {
    setCredentials(username, password);
    expect((await withToken(token, SETTINGS_URL)).status).toBe(401);
    expect((await withToken(token, SETTINGS_URL, { method: "POST", body: GOOD })).status).toBe(401);
  }
  expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);

  setCredentials();
  expect((await withToken(token, SETTINGS_URL)).status).toBe(200);
});

test("the token itself never reaches the log", async () => {
  const cookie = await logIn();
  const { id, token } = await makeToken(cookie);
  await withToken(token, SETTINGS_URL, { method: "POST", body: GOOD });
  await call("/api/admin/tokens/revoke", { method: "POST", body: { id }, cookie });
  await saveSettings(DEFAULT_SETTINGS);
  // Even if some code logged it by mistake. addLog is what console.log feeds, without printing it here.
  addLog("info", ["Oops, printed", token]);
  addLog("error", [`Authorization: Bearer ${token}`]);

  const logs = recentLogs().map((entry) => entry.text).join("\n");
  expect(logs).not.toContain(token);
  expect(logs).not.toContain(token.slice(3));
  expect(logs).toContain("Oops, printed [hidden]");
});
