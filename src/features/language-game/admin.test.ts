import { afterAll, afterEach, beforeAll, expect, setSystemTime, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { startWebServer } from "../../platform/web/server";
import { db, runMigrations } from "../../platform/db";
import { sessions } from "../../platform/db/schema";
import { languageGame } from "./index";
import * as gameSettingsSteps from "./application/game-settings";
import { DEFAULT_SETTINGS, type GameSettings } from "./domain/settings";
import { gameSettings } from "./infrastructure/schema";
import { settingsRepository } from "./infrastructure/settings-repository";
import { checkSettings } from "./presentation/web/controllers/settings";

// The settings steps with the real database behind them, the way index.ts wires them.
const loadSettings = () => gameSettingsSteps.loadSettings(settingsRepository);
const saveSettings = (settings: GameSettings) => gameSettingsSteps.saveSettings(settingsRepository, settings);
const settingsForNewGame = () => gameSettingsSteps.settingsForNewGame(settingsRepository);

// The game's settings route behind the platform's admin login, through the real server, so the
// same-origin check is part of what's tested. Discord is faked. The login on its own is tested in
// platform/web/admin.test.ts.
const USERNAME = "test-admin-name";
const PASSWORD = "test-admin-words";
const DISCORD_SESSION = "test-admin-discord-session";
const DISCORD_USER = "test-admin-discord-user";
const SETTINGS_URL = "/api/admin/settings";
const GOOD = { countdownSeconds: 12, answersOpen: "after", answerSeconds: 45, timerStart: "clip-end" };

const savedEnv = {
  username: process.env.ADMIN_USERNAME,
  password: process.env.ADMIN_PASSWORD,
  publicUrl: process.env.PUBLIC_URL,
};

let server: ReturnType<typeof startWebServer>;
let origin = "";
// Each test gets its own "client", so failures in one can't throttle another. The login is shared with
// platform/web/admin.test.ts in the same test run, so these use other addresses than that file.
let clients = 0;
const newClient = () => `192.0.2.${++clients}`;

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
  await db.insert(sessions).values({
    idHash: createHash("sha256").update(DISCORD_SESSION).digest("hex"),
    userId: DISCORD_USER,
    displayName: "Test Player",
    expiresAt: new Date(Date.now() + 60_000),
  });
});

afterEach(() => {
  setSystemTime();
  setCredentials();
  process.env.PUBLIC_URL = "http://test.invalid";
});

afterAll(async () => {
  server.stop(true);
  await db.delete(sessions).where(eq(sessions.userId, DISCORD_USER));
  await saveSettings(DEFAULT_SETTINGS);
  restoreEnv("ADMIN_USERNAME", savedEnv.username);
  restoreEnv("ADMIN_PASSWORD", savedEnv.password);
  restoreEnv("PUBLIC_URL", savedEnv.publicUrl);
});

function get(path: string, cookie?: string) {
  return fetch(origin + path, { headers: cookie ? { cookie } : {} });
}

function post(path: string, body: unknown, options: { cookie?: string; client?: string | undefined; origin?: string } = {}) {
  const headers: Record<string, string> = { origin: options.origin ?? origin, "content-type": "application/json" };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.client) headers["cf-connecting-ip"] = options.client;
  return fetch(origin + path, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

const tryLogin = (client: string | undefined, password = PASSWORD, username = USERNAME) =>
  post("/dashboard/login", { username, password }, { client });

async function logIn() {
  setCredentials();
  const response = await tryLogin(newClient());
  expect(response.status).toBe(204);
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

test("logged out: the page is only a login form, and the settings API refuses GET and POST", async () => {
  setCredentials();
  await saveSettings({ ...DEFAULT_SETTINGS, answerSeconds: 271 });

  const page = await get("/dashboard");
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain('type="password"');
  expect(html).not.toContain("271");
  expect(html).not.toContain("answerSeconds");
  expect(html).not.toContain(SETTINGS_URL);

  expect((await get(SETTINGS_URL)).status).toBe(401);
  expect((await post(SETTINGS_URL, GOOD)).status).toBe(401);
  expect((await fetch(origin + SETTINGS_URL, { method: "PUT", headers: { origin } })).status).toBe(401);
  expect((await loadSettings()).answerSeconds).toBe(271);
  await saveSettings(DEFAULT_SETTINGS);
});

test("POSTs from another site are refused, whether logging in or saving", async () => {
  const cookie = await logIn();
  const elsewhere = { origin: "https://elsewhere.invalid", cookie };
  expect((await post("/dashboard/login", { username: USERNAME, password: PASSWORD }, elsewhere)).status).toBe(403);
  expect((await post(SETTINGS_URL, GOOD, elsewhere)).status).toBe(403);
  expect((await post("/dashboard/logout", {}, elsewhere)).status).toBe(403);
});

test("empty or missing settings lock the dashboard, and an existing session stops working", async () => {
  const cookie = await logIn();
  for (const [username, password] of [
    ["", PASSWORD],
    [USERNAME, ""],
    ["", ""],
    ["  ", "  "],
  ]) {
    setCredentials(username, password);
    const page = await get("/dashboard", cookie);
    expect(page.status).toBe(503);
    const html = await page.text();
    expect(html).toContain("isn't set up");
    expect(html).not.toContain("<form");
    expect((await tryLogin(newClient(), password!, username!)).status).toBe(503);
    expect((await get(SETTINGS_URL, cookie)).status).toBe(401);
    expect((await post(SETTINGS_URL, GOOD, { cookie })).status).toBe(401);
  }

  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
  expect((await get("/dashboard")).status).toBe(503);
  expect((await tryLogin(newClient(), "", "")).status).toBe(503);
  expect((await get(SETTINGS_URL)).status).toBe(401);
});

test("a Discord login never grants admin, and an admin session isn't a Discord login", async () => {
  setCredentials();
  const discord = `lj_session=${DISCORD_SESSION}`;
  // It really is a working Discord session.
  expect((await get("/api/me", discord)).status).toBe(200);

  for (const cookie of [discord, `lj_admin_session=${DISCORD_SESSION}`]) {
    expect(await (await get("/dashboard", cookie)).text()).not.toContain(SETTINGS_URL);
    expect((await get(SETTINGS_URL, cookie)).status).toBe(401);
    expect((await post(SETTINGS_URL, GOOD, { cookie })).status).toBe(401);
  }

  const admin = await logIn();
  expect((await get("/api/me", admin)).status).toBe(401);
  expect((await get("/api/me", admin.replace("lj_admin_session", "lj_session"))).status).toBe(401);
});

test("logging out ends the session", async () => {
  const cookie = await logIn();
  expect((await get(SETTINGS_URL, cookie)).status).toBe(200);
  const out = await post("/dashboard/logout", {}, { cookie });
  expect(out.status).toBe(204);
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await get(SETTINGS_URL, cookie)).status).toBe(401);
});

test("a session ends after 12 hours", async () => {
  const start = Date.now();
  setSystemTime(start);
  const cookie = await logIn();
  setSystemTime(start + 11 * 60 * 60 * 1000);
  expect((await get(SETTINGS_URL, cookie)).status).toBe(200);
  setSystemTime(start + 12 * 60 * 60 * 1000 + 1000);
  expect((await get(SETTINGS_URL, cookie)).status).toBe(401);
});

test("an admin sees the form, saves settings, and they load back", async () => {
  const cookie = await logIn();
  const page = await get("/dashboard", cookie);
  const html = await page.text();
  expect(html).toContain(SETTINGS_URL);
  expect(html).toContain("from the next game");
  expect(page.headers.get("cache-control")).toBe("no-store");

  expect(await (await get(SETTINGS_URL, cookie)).json()).toEqual({ settings: DEFAULT_SETTINGS });

  const saved = await post(SETTINGS_URL, GOOD, { cookie });
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ settings: GOOD });
  expect(await (await get(SETTINGS_URL, cookie)).json()).toEqual({ settings: GOOD });
  expect(await loadSettings()).toEqual(GOOD as typeof DEFAULT_SETTINGS);

  // Saving again changes the one row, it doesn't add another.
  await post(SETTINGS_URL, { ...GOOD, answerSeconds: 46 }, { cookie });
  expect((await db.select().from(gameSettings)).length).toBe(1);
  await saveSettings(DEFAULT_SETTINGS);
});

test("the server rejects bad values with a 400 and saves nothing", async () => {
  const cookie = await logIn();
  await saveSettings(DEFAULT_SETTINGS);
  const bad: unknown[] = [
    { ...GOOD, countdownSeconds: -1 },
    { ...GOOD, countdownSeconds: 61 },
    { ...GOOD, countdownSeconds: 1.5 },
    { ...GOOD, countdownSeconds: "5" },
    { ...GOOD, countdownSeconds: null },
    { ...GOOD, answerSeconds: 4 },
    { ...GOOD, answerSeconds: 301 },
    { ...GOOD, answerSeconds: 30.5 },
    { ...GOOD, answersOpen: "sometimes" },
    { ...GOOD, timerStart: "whenever" },
    { ...GOOD, extra: true },
    { countdownSeconds: 5 },
    [],
    null,
    "not json",
  ];
  for (const body of bad) {
    const response = await post(SETTINGS_URL, body, { cookie });
    expect(response.status).toBe(400);
    expect(Object.keys(((await response.json()) as { errors: object }).errors).length).toBeGreaterThan(0);
  }
  expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
});

test("the limits themselves are allowed", () => {
  for (const [countdownSeconds, answerSeconds] of [
    [0, 5],
    [60, 300],
  ]) {
    expect(checkSettings({ ...GOOD, countdownSeconds, answerSeconds }).ok).toBe(true);
  }
});

test("reading settings falls back to the defaults for a missing row or a bad number", async () => {
  await db.delete(gameSettings);
  expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  expect(await settingsForNewGame()).toEqual(DEFAULT_SETTINGS);

  await db.insert(gameSettings).values({ id: 1, countdownSeconds: -3, answerSeconds: 9999, answersOpen: "after" });
  expect(await loadSettings()).toEqual({ ...DEFAULT_SETTINGS, answersOpen: "after" });
  await saveSettings(DEFAULT_SETTINGS);
});

test("nothing logs the username, the password or a cookie, even when a request fails", async () => {
  const cookie = await logIn();
  const logs = [spyOn(console, "error"), spyOn(console, "log"), spyOn(console, "warn")];
  const loggedOut = await post("/dashboard/login", { username: "typed-name", password: "typed-word" }, { client: newClient() });
  expect(loggedOut.status).toBe(401);
  await get(SETTINGS_URL, cookie);
  const written = logs.flatMap((log) => log.mock.calls.flat()).join(" ");
  logs.forEach((log) => log.mockRestore());
  expect(written).not.toContain("typed-name");
  expect(written).not.toContain("typed-word");
  expect(written).not.toContain(cookie);
});
