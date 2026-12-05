import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { playerLoginRoutes, type AuthSettings, type Fetcher } from "./player-login";
import { answer, startWebServer } from "./server";
import { db, runMigrations } from "../db";
import { sessions } from "../db/schema";

// Real database, Discord faked. A player's game history is tested in features/language-game/web/history.test.ts.
const ORIGIN = "https://test.invalid";
const SETTINGS: AuthSettings = {
  clientId: "test-client-id",
  clientSecret: "test-client-secret",
  publicOrigin: ORIGIN,
  secure: true,
  ready: true,
};
const ALICE = "test-auth-user-alice";
const NEW_USER = "test-auth-user-new";

const hash = (id: string) => createHash("sha256").update(id).digest("hex");

function get(path: string, cookie?: string) {
  return new Request(ORIGIN + path, { headers: cookie ? { cookie } : {} });
}

// Calls the login routes the way the server does, after its same-page check.
function request(req: Request, settings = SETTINGS, fetcher: Fetcher = neverCalled) {
  return answer(playerLoginRoutes(() => settings, fetcher), req);
}

const neverCalled: Fetcher = async () => {
  throw new Error("Discord should not have been called");
};

async function addSession(sessionId: string, userId: string, expiresAt: Date) {
  await db.insert(sessions).values({ idHash: hash(sessionId), userId, displayName: "Test Player", expiresAt });
}

beforeAll(async () => {
  await runMigrations();
});

afterAll(async () => {
  await db.delete(sessions).where(like(sessions.userId, "test-auth-user-%"));
});

test("login sends only the identify scope and a state that matches its short-lived cookie", async () => {
  const response = await request(get("/auth/login"));
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location")!);
  expect(location.origin + location.pathname).toBe("https://discord.com/oauth2/authorize");
  expect(location.searchParams.get("scope")).toBe("identify");
  expect(location.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/auth/callback`);
  const state = location.searchParams.get("state")!;
  expect(state.length).toBeGreaterThanOrEqual(32);
  const [cookie] = response.headers.getSetCookie();
  expect(cookie).toStartWith(`lj_login_state=${state};`);
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("SameSite=Lax");
  expect(cookie).toContain("Secure");
});

test("redirect_uri ignores the request's Host and only uses PUBLIC_URL", async () => {
  const response = await request(new Request(`${ORIGIN}/auth/login`, { headers: { host: "evil.invalid", "x-forwarded-host": "evil.invalid" } }));
  expect(new URL(response.headers.get("location")!).searchParams.get("redirect_uri")).toBe(`${ORIGIN}/auth/callback`);
});

test("login opened on another address goes to PUBLIC_URL first", async () => {
  const response = await request(new Request("http://127.0.0.1:3100/auth/login"));
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe(`${ORIGIN}/auth/login`);
  expect(response.headers.getSetCookie()).toEqual([]);
});

test("login behind the tunnel, which arrives as plain http, doesn't redirect to itself", async () => {
  const response = await request(new Request("http://test.invalid/auth/login"));
  expect(new URL(response.headers.get("location")!).origin).toBe("https://discord.com");
});

test.each([
  ["a different state", "/auth/callback?code=abc&state=wrong", "lj_login_state=right"],
  ["no state cookie", "/auth/callback?code=abc&state=right", undefined],
  ["no state in the address", "/auth/callback?code=abc", "lj_login_state=right"],
])("callback with %s is refused without calling Discord", async (_name, path, cookie) => {
  const response = await request(get(path, cookie));
  expect(response.status).toBe(400);
  expect(response.headers.getSetCookie().join()).not.toContain("lj_session=");
});

test("a good callback saves a hashed session and keeps no Discord token", async () => {
  const calls: { url: string; body: string }[] = [];
  const discord: Fetcher = async (url, init) => {
    calls.push({ url, body: String(init?.body ?? "") });
    if (url.endsWith("/oauth2/token")) {
      return Response.json({ access_token: "fake-access", refresh_token: "fake-refresh", token_type: "Bearer" });
    }
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-access");
    return Response.json({ id: NEW_USER, username: "new_user", global_name: "New Player" });
  };
  const response = await request(get("/auth/callback?code=fake-code&state=right", "lj_login_state=right"), SETTINGS, discord);
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/");

  const form = new URLSearchParams(calls[0]!.body);
  expect(form.get("code")).toBe("fake-code");
  expect(form.get("redirect_uri")).toBe(`${ORIGIN}/auth/callback`);

  const sessionCookie = response.headers.getSetCookie().find((value) => value.startsWith("lj_session="))!;
  expect(sessionCookie).toContain("HttpOnly");
  expect(sessionCookie).toContain("SameSite=Lax");
  expect(sessionCookie).toContain("Secure");
  const sessionId = sessionCookie.split(";")[0]!.split("=")[1]!;
  expect(Buffer.from(sessionId, "base64url").length).toBe(32);

  const [row] = await db.select().from(sessions).where(eq(sessions.userId, NEW_USER));
  expect(row!.idHash).toBe(hash(sessionId));
  expect(row!.displayName).toBe("New Player");
  expect(JSON.stringify(row)).not.toContain("fake-access");
  const days = (row!.expiresAt.getTime() - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(6.99);
  expect(days).toBeLessThanOrEqual(7);

  const me = await request(get("/api/me", `lj_session=${sessionId}`));
  expect(await me.json()).toEqual({ id: NEW_USER, name: "New Player" });

  // The stored hash on its own must not work as a cookie.
  expect((await request(get("/api/me", `lj_session=${row!.idHash}`))).status).toBe(401);
});

test("a refusal from Discord creates no session and logs no code or secret", async () => {
  const logged: unknown[][] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => logged.push(args);
  try {
    const refused: Fetcher = async () => new Response('{"error":"invalid_grant"}', { status: 400 });
    const response = await request(get("/auth/callback?code=fake-secret-code&state=s", "lj_login_state=s"), SETTINGS, refused);
    expect(response.status).toBe(502);
    expect(response.headers.getSetCookie().join()).not.toContain("lj_session=");
  } finally {
    console.error = realError;
  }
  const text = JSON.stringify(logged);
  expect(text).not.toContain("fake-secret-code");
  expect(text).not.toContain(SETTINGS.clientSecret);
});

test("missing settings show that login isn't set up, without calling Discord", async () => {
  const off = { ...SETTINGS, clientSecret: "", ready: false };
  const page = await request(get("/auth/login"), off);
  expect(page.status).toBe(503);
  expect(await page.text()).toContain("isn't set up");
  expect((await request(get("/auth/callback?code=a&state=b", "lj_login_state=b"), off)).status).toBe(503);
  const me = await request(get("/api/me"), off);
  expect(me.status).toBe(401);
  expect(await me.json()).toMatchObject({ loginAvailable: false });
});

test.each(["/api/me"])("%s answers 401 for no, unknown or expired sessions", async (path) => {
  await addSession("test-expired-session", ALICE, new Date(Date.now() - 1000));
  expect((await request(get(path))).status).toBe(401);
  expect((await request(get(path, "lj_session=test-unknown-session"))).status).toBe(401);
  expect((await request(get(path, "lj_session=test-expired-session"))).status).toBe(401);
  await db.delete(sessions).where(eq(sessions.idHash, hash("test-expired-session")));
});

test("logout deletes the session and clears the cookie", async () => {
  await addSession("test-logout-session", ALICE, new Date(Date.now() + 60_000));
  const response = await request(
    new Request(`${ORIGIN}/auth/logout`, { method: "POST", headers: { cookie: "lj_session=test-logout-session" } }),
  );
  expect(response.status).toBe(204);
  expect(response.headers.getSetCookie()[0]).toContain("Max-Age=0");
  expect(await db.select().from(sessions).where(eq(sessions.idHash, hash("test-logout-session")))).toEqual([]);
});

test("logout from another website is refused and the session survives", async () => {
  await addSession("test-csrf-session", ALICE, new Date(Date.now() + 60_000));
  const server = startWebServer(0, {} as never, []);
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/auth/logout`, {
      method: "POST",
      headers: { origin: "https://evil.invalid", cookie: "lj_session=test-csrf-session" },
    });
    expect(response.status).toBe(403);
    expect(await db.select().from(sessions).where(eq(sessions.idHash, hash("test-csrf-session")))).toHaveLength(1);
  } finally {
    server.stop(true);
    await db.delete(sessions).where(eq(sessions.idHash, hash("test-csrf-session")));
  }
});

test("login can send the player back to a page on this site, and only to one", async () => {
  const login = await request(get("/auth/login?next=/play"));
  const state = new URL(login.headers.get("location")!).searchParams.get("state")!;
  const nextCookie = login.headers.getSetCookie().find((value) => value.startsWith("lj_login_next="))!;
  expect(nextCookie).toStartWith("lj_login_next=/play;");
  expect(nextCookie).toContain("Path=/auth");

  // Opened on another address, the page to come back to is kept on the way.
  const elsewhere = await request(new Request("http://127.0.0.1:3100/auth/login?next=/play"));
  expect(elsewhere.headers.get("location")).toBe(`${ORIGIN}/auth/login?next=%2Fplay`);

  for (const bad of ["https://evil.invalid", "//evil.invalid", "/\\evil.invalid", "javascript:alert(1)"]) {
    const response = await request(get(`/auth/login?next=${encodeURIComponent(bad)}`));
    expect(response.headers.getSetCookie().join()).not.toContain("lj_login_next=");
  }

  const discord: Fetcher = async (url) =>
    url.endsWith("/oauth2/token") ? Response.json({ access_token: "a" }) : Response.json({ id: NEW_USER, username: "n" });
  const back = await request(get(`/auth/callback?code=c&state=${state}`, `lj_login_state=${state}; lj_login_next=/play`), SETTINGS, discord);
  expect(back.headers.get("location")).toBe("/play");
  expect(back.headers.getSetCookie().join()).toContain("lj_login_next=; Max-Age=0");

  const cancelled = await request(get("/auth/callback?error=access_denied&state=s", "lj_login_state=s; lj_login_next=/play"));
  expect(cancelled.headers.get("location")).toBe("/play");
  const tampered = await request(get("/auth/callback?error=access_denied&state=s", "lj_login_state=s; lj_login_next=//evil.invalid"));
  expect(tampered.headers.get("location")).toBe("/");
});
