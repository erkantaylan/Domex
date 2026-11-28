import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from "bun:test";
import { createHash } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { startWebServer } from "./server";
import { db, runMigrations } from "../db";
import { adminTokens } from "../db/schema";

// Goes through the real server, like admin.test.ts, so the same-page check is part of what's tested.
// Tokens on the game's routes, where they're allowed, are tested in features/language-game/web/admin-tokens.test.ts.
const USERNAME = "test-token-admin";
const PASSWORD = "test-token-words";
const NAME_PREFIX = "test-token-";
const SETTINGS_URL = "/api/admin/settings";

const savedEnv = { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD };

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
    [],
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
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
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

test("making a token needs the login, and the database keeps only its hash", async () => {
  expect((await call("/api/admin/tokens", { method: "POST", body: { name: `${NAME_PREFIX}x` } })).status).toBe(401);
  expect((await call("/api/admin/tokens")).status).toBe(401);

  const cookie = await logIn();
  const made = await makeToken(cookie);
  expect(made.token).toMatch(/^lj_[\w-]{43}$/);

  const [row] = await db.select().from(adminTokens).where(eq(adminTokens.id, made.id));
  expect(row!.tokenHash).toBe(createHash("sha256").update(made.token).digest("hex"));
  expect(JSON.stringify(row)).not.toContain(made.token);
  expect(JSON.stringify(await (await call("/api/admin/tokens", { cookie })).json())).not.toContain(made.token);

  // A token can't make more tokens or revoke any, even with the login cookie next to it.
  for (const extra of [{}, { cookie }]) {
    expect((await withToken(made.token, "/api/admin/tokens", { method: "POST", body: { name: `${NAME_PREFIX}y` }, ...extra })).status).toBe(401);
    expect((await withToken(made.token, "/api/admin/tokens", extra)).status).toBe(401);
    expect((await withToken(made.token, "/api/admin/tokens/revoke", { method: "POST", body: { id: made.id }, ...extra })).status).toBe(401);
  }
  expect((await listed(cookie, made.id))!.status).toBe("active");
});

test("a bad token name is refused", async () => {
  const cookie = await logIn();
  for (const name of ["", "   ", "x".repeat(41), "line\nbreak", 5]) {
    expect((await call("/api/admin/tokens", { method: "POST", body: { name }, cookie })).status).toBe(400);
  }
});

test("a token is refused everywhere else, and its cookie doesn't help", async () => {
  const cookie = await logIn();
  const { token } = await makeToken(cookie);
  for (const extra of [{}, { cookie }]) {
    expect((await withToken(token, "/api/send", { method: "POST", body: { channelId: "1", text: "hi" }, ...extra })).status).toBe(401);
    expect((await withToken(token, "/api/voice/play", { method: "POST", body: {}, ...extra })).status).toBe(401);
    expect((await withToken(token, "/api/voice", extra)).status).toBe(401);
    expect((await withToken(token, "/api/channels", extra)).status).toBe(401);
    expect((await withToken(token, "/api/messages", extra)).status).toBe(401);

    const page = await (await withToken(token, "/dashboard", extra)).text();
    expect(page).toContain('type="password"');
    expect(page).not.toContain(SETTINGS_URL);

    const testing = await withToken(token, "/dashboard/testing", extra);
    expect(testing.status).toBe(302);
    expect(testing.headers.get("location")).toBe("/dashboard");
  }
  // The same cookie on its own still works, so it really was the token that was judged.
  expect((await call("/api/messages", { cookie })).status).toBe(200);
});
