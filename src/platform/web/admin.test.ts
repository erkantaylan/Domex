import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from "bun:test";
import { login, type AdminSettings } from "./admin-login";
import { startWebServer } from "./server";

// Goes through the real server, so the same-origin check is part of what's tested. Discord is faked.
// The game's admin routes behind this login are tested in features/language-game/web/admin.test.ts.
const USERNAME = "test-admin-name";
const PASSWORD = "test-admin-words";

const savedEnv = {
  username: process.env.ADMIN_USERNAME,
  password: process.env.ADMIN_PASSWORD,
  publicUrl: process.env.PUBLIC_URL,
};

let server: ReturnType<typeof startWebServer>;
let origin = "";
// Each test gets its own "client", so failures in one can't throttle another.
let clients = 0;
const newClient = () => `198.51.100.${++clients}`;

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function setCredentials(username = USERNAME, password = PASSWORD) {
  process.env.ADMIN_USERNAME = username;
  process.env.ADMIN_PASSWORD = password;
}

beforeAll(() => {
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
  process.env.PUBLIC_URL = "http://test.invalid";
});

afterAll(() => {
  server.stop(true);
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

test("the main page has no dashboard in it and no link to it", async () => {
  const html = await (await get("/")).text();
  expect(html.toLowerCase()).not.toContain("dashboard");
  expect(html).not.toContain("/api/admin");
});

test("a wrong password or username is refused without a session", async () => {
  setCredentials();
  const client = newClient();
  for (const [username, password] of [
    [USERNAME, "wrong"],
    ["wrong", PASSWORD],
    ["", ""],
  ]) {
    const response = await tryLogin(client, password, username);
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
});

test("a login with the wrong shape is a bad request", async () => {
  setCredentials();
  expect((await post("/dashboard/login", "not json", { client: newClient() })).status).toBe(400);
  expect((await post("/dashboard/login", { username: 1, password: [] }, { client: newClient() })).status).toBe(400);
  const huge = { username: USERNAME, password: "x".repeat(5000) };
  expect((await post("/dashboard/login", huge, { client: newClient() })).status).toBe(400);
});

test("the session cookie is locked down, 12 hours long, and random", async () => {
  setCredentials();
  process.env.PUBLIC_URL = "https://test.invalid";
  const first = (await tryLogin(newClient())).headers.get("set-cookie")!;
  const second = (await tryLogin(newClient())).headers.get("set-cookie")!;
  expect(first).toMatch(/^lj_admin_session=[\w-]{43,}; /);
  expect(first).toContain("Max-Age=43200");
  expect(first).toContain("HttpOnly");
  expect(first).toContain("SameSite=Strict");
  expect(first).toContain("Secure");
  expect(first.split(";")[0]).not.toBe(second.split(";")[0]);

  process.env.PUBLIC_URL = "http://test.invalid";
  expect((await tryLogin(newClient())).headers.get("set-cookie")).not.toContain("Secure");
});

test("five wrong passwords are refused for 15 minutes, even with the right one, per client", async () => {
  setCredentials();
  const client = newClient();
  const start = Date.now();
  setSystemTime(start);
  for (let i = 0; i < 5; i++) expect((await tryLogin(client, "wrong")).status).toBe(401);

  const refused = await tryLogin(client);
  expect(refused.status).toBe(429);
  expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);

  // Someone else isn't affected.
  expect((await tryLogin(newClient())).status).toBe(204);

  setSystemTime(start + 15 * 60 * 1000 + 1000);
  expect((await tryLogin(client)).status).toBe(204);
});

test("old failures fall out of the window, and a right password clears them", async () => {
  setCredentials();
  const client = newClient();
  const start = Date.now();
  setSystemTime(start);
  for (let i = 0; i < 4; i++) expect((await tryLogin(client, "wrong")).status).toBe(401);
  setSystemTime(start + 16 * 60 * 1000);
  for (let i = 0; i < 4; i++) expect((await tryLogin(client, "wrong")).status).toBe(401);
  expect((await tryLogin(client)).status).toBe(204);
  for (let i = 0; i < 5; i++) expect((await tryLogin(client, "wrong")).status).toBe(401);
  expect((await tryLogin(client)).status).toBe(429);
});

test("wrong tries sent at the same moment can't get past the limit", async () => {
  setCredentials();
  const client = newClient();
  const results = await Promise.all(Array.from({ length: 20 }, () => tryLogin(client, "wrong")));
  expect(results.filter((response) => response.status === 401).length).toBe(5);
  expect(results.filter((response) => response.status === 429).length).toBe(15);
});

test("without the tunnel's header everyone shares one bucket", async () => {
  setCredentials();
  const start = Date.now();
  setSystemTime(start);
  for (let i = 0; i < 5; i++) expect((await tryLogin(undefined, "wrong")).status).toBe(401);
  expect((await tryLogin(undefined)).status).toBe(429);
});

test("the failure map stays limited: when full, new clients share a bucket and old ones stay refused", async () => {
  const settings: AdminSettings = { username: USERNAME, password: PASSWORD, secure: false, ready: true };
  const attempt = (client: string, password = "wrong") =>
    login(
      new Request(`${origin}/dashboard/login`, {
        method: "POST",
        headers: { "cf-connecting-ip": client },
        body: JSON.stringify({ username: USERNAME, password }),
      }),
      settings,
    ) as Promise<Response>;

  const start = Date.now();
  setSystemTime(start);
  const first = newClient();
  for (let i = 0; i < 5; i++) await attempt(first);
  for (let i = 0; i < 2100; i++) await attempt(`flood-${i}`);

  expect((await attempt(first, PASSWORD)).status).toBe(429);
  // The flood went over the limit, so the shared overflow bucket is already used up.
  expect((await attempt("late-other", PASSWORD)).status).toBe(429);

  // Once the failures age out, the map frees up.
  setSystemTime(start + 16 * 60 * 1000);
  expect((await attempt("late-other", PASSWORD)).status).toBe(204);
});

test("a very long client header can't grow the map's keys", async () => {
  setCredentials();
  const client = "x".repeat(70);
  for (let i = 0; i < 5; i++) await tryLogin(client, "wrong");
  // Same first 64 characters, so the same bucket.
  expect((await tryLogin("x".repeat(90))).status).toBe(429);
});
