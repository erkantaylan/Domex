import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { z } from "zod";
import type { Player, Route } from "../feature";
import { playerLoginSettings } from "../config";
import { db } from "../db";
import { sessions } from "../db/schema";
import { done, html, privateJson, redirect } from "./respond";
import { page, publicLinks } from "./views/page";

// Players log in with Discord. The platform keeps who they are; features ask through the "player" who.
const DISCORD_API = "https://discord.com/api/v10";
const STATE_COOKIE = "lj_login_state";
// Where to send the player after logging in, like /play. Home when there's none.
const NEXT_COOKIE = "lj_login_next";
const SESSION_COOKIE = "lj_session";
const STATE_SECONDS = 10 * 60;
const SESSION_SECONDS = 7 * 24 * 60 * 60;

export type AuthSettings = {
  clientId: string;
  clientSecret: string;
  publicOrigin: string;
  secure: boolean;
  // False when a setting is missing. The bot and the page still run, only login is off.
  ready: boolean;
};

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function readAuthSettings(): AuthSettings {
  const { clientId, clientSecret, publicUrl: publicUrlText } = playerLoginSettings();
  let publicUrl: URL | null = null;
  try {
    publicUrl = new URL(publicUrlText);
  } catch {}
  const web = publicUrl?.protocol === "https:" || publicUrl?.protocol === "http:";
  return {
    clientId,
    clientSecret,
    publicOrigin: web ? publicUrl!.origin : "",
    secure: publicUrl?.protocol === "https:",
    ready: Boolean(clientId && clientSecret && web),
  };
}

export function readCookie(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, value] = part.trim().split("=");
    if (key === name) return value || null;
  }
  return null;
}

function cookie(name: string, value: string, maxAge: number, path: string, secure: boolean) {
  return `${name}=${value}; Max-Age=${maxAge}; Path=${path}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function hashOf(sessionId: string) {
  return createHash("sha256").update(sessionId).digest("hex");
}

function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function messagePage(status: number, message: string, setCookie?: string) {
  // Only fixed sentences from this file ever go in here, never anything from the request.
  const body = page({
    title: "Login",
    links: publicLinks,
    body: `<div class="alert flex-column align-items-start"><p>${message}</p><p><a class="alert-link" href="/">Back to the page</a></p></div>`,
  });
  return html(body, status, { "cache-control": "no-store", ...(setCookie ? { "set-cookie": setCookie } : {}) });
}

// Only a plain path on this site, so a login link can't send the player to another website.
const nextPath = z
  .string()
  .regex(/^\/[A-Za-z0-9_\-/]*$/)
  .refine((path) => !path.startsWith("//"));

function safeNext(value: string | null) {
  const parsed = nextPath.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// The parts of Discord's two answers that are used. Anything else in them is ignored.
const discordToken = z.object({ access_token: z.string() });
const discordUser = z.object({ id: z.string(), username: z.string().optional(), global_name: z.string().nullish() });

function startLogin(request: Request, settings: AuthSettings) {
  if (!settings.ready) return messagePage(503, "Login isn't set up yet.");
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  // The state cookie has to land on the address Discord will send the player back to.
  // Host only: behind the tunnel this server sees http even when the public address is https.
  if (new URL(request.url).host !== new URL(settings.publicOrigin).host) {
    return redirect(`${settings.publicOrigin}/auth/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  }

  const state = randomBytes(32).toString("base64url");
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: settings.clientId,
    scope: "identify",
    state,
    redirect_uri: `${settings.publicOrigin}/auth/callback`,
  }).toString();
  const cookies = [cookie(STATE_COOKIE, state, STATE_SECONDS, "/auth", settings.secure)];
  if (next) cookies.push(cookie(NEXT_COOKIE, next, STATE_SECONDS, "/auth", settings.secure));
  return redirect(authorize.toString(), cookies);
}

// Trades the one-time code for who this person is. Discord's token is used once and then forgotten.
// Logs say only which step failed: errors and bodies here could hold the code or a token.
async function askDiscordWhoItIs(code: string, settings: AuthSettings, fetcher: Fetcher) {
  let step = "token request";
  try {
    const tokenResponse = await fetcher(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        redirect_uri: `${settings.publicOrigin}/auth/callback`,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) throw new Error();
    const { access_token: accessToken } = discordToken.parse(await tokenResponse.json());

    step = "user request";
    const userResponse = await fetcher(`${DISCORD_API}/users/@me`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userResponse.ok) throw new Error();
    const user = discordUser.parse(await userResponse.json());
    // The display name when there is one, otherwise the username.
    const name = user.global_name || user.username;
    if (name === undefined) throw new Error();
    return { id: user.id, name };
  } catch {
    console.error(`Discord login failed at the ${step}.`);
    return null;
  }
}

async function callback(request: Request, settings: AuthSettings, fetcher: Fetcher) {
  if (!settings.ready) return messagePage(503, "Login isn't set up yet.");
  const clearState = cookie(STATE_COOKIE, "", 0, "/auth", settings.secure);
  const next = safeNext(readCookie(request, NEXT_COOKIE));
  const clearNext = next ? [cookie(NEXT_COOKIE, "", 0, "/auth", settings.secure)] : [];
  const params = new URL(request.url).searchParams;
  const expected = readCookie(request, STATE_COOKIE);
  const state = params.get("state");
  if (!expected || !state || !sameText(expected, state)) {
    return messagePage(400, "That login link wasn't valid or has expired. Please try again.", clearState);
  }

  // The player pressed Cancel on Discord's page.
  if (params.has("error")) return redirect(next ?? "/", [clearState, ...clearNext]);

  const code = params.get("code");
  if (!code) return messagePage(400, "Discord didn't finish the login. Please try again.", clearState);

  const user = await askDiscordWhoItIs(code, settings, fetcher);
  if (!user) return messagePage(502, "Discord couldn't confirm the login. Please try again.", clearState);

  await db.delete(sessions).where(lte(sessions.expiresAt, new Date()));
  const sessionId = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    idHash: hashOf(sessionId),
    userId: user.id,
    displayName: user.name,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  return redirect(next ?? "/", [clearState, ...clearNext, cookie(SESSION_COOKIE, sessionId, SESSION_SECONDS, "/", settings.secure)]);
}

async function logout(request: Request, settings: AuthSettings) {
  const sessionId = readCookie(request, SESSION_COOKIE);
  if (sessionId) await db.delete(sessions).where(eq(sessions.idHash, hashOf(sessionId)));
  return done([cookie(SESSION_COOKIE, "", 0, "/", settings.secure)]);
}

// The player behind the request's session cookie, or null.
export async function playerOf(request: Request): Promise<Player | null> {
  const sessionId = readCookie(request, SESSION_COOKIE);
  if (!sessionId) return null;
  const [session] = await db
    .select({ id: sessions.userId, name: sessions.displayName })
    .from(sessions)
    .where(and(eq(sessions.idHash, hashOf(sessionId)), gt(sessions.expiresAt, new Date())));
  return session ?? null;
}

// What a "player" route answers when nobody is logged in. The page uses loginAvailable to say why.
export function notLoggedInPlayer(settings: AuthSettings = readAuthSettings()) {
  return privateJson({ error: "Not logged in", loginAvailable: settings.ready }, 401);
}

// /api/me is how the page asks whether anyone is logged in, so it's open to anyone and answers 401 itself.
async function me(request: Request, settings: AuthSettings) {
  const player = await playerOf(request);
  return player ? privateJson(player) : notLoggedInPlayer(settings);
}

// Settings are read on every request, because the tests change them while the server runs.
export function playerLoginRoutes(settings: () => AuthSettings = readAuthSettings, fetcher: Fetcher = fetch): Route[] {
  return [
    { method: "GET", path: "/auth/login", who: "anyone", handle: (request) => startLogin(request, settings()) },
    { method: "GET", path: "/auth/callback", who: "anyone", handle: (request) => callback(request, settings(), fetcher) },
    // The server has already checked that this POST came from our own page.
    { method: "POST", path: "/auth/logout", who: "anyone", handle: (request) => logout(request, settings()) },
    { method: "GET", path: "/api/me", who: "anyone", handle: (request) => me(request, settings()) },
  ];
}
