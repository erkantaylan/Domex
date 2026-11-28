import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Admin, Route } from "../feature";
import { adminLoginSettings } from "../config";
import { tokenName } from "./admin-tokens";
import { readAuthSettings, readCookie } from "./player-login";
import { readBody } from "./read-body";
import { privateJson } from "./respond";

// The dashboard's own login: one shared admin from the environment, separate from Discord login.
// A Discord session is never looked at here, so it can't grant admin.
const ADMIN_COOKIE = "lj_admin_session";
const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 100;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 2000;
const SHARED_BUCKET = "shared";
const OVERFLOW_BUCKET = "overflow";

export type AdminSettings = {
  username: string;
  password: string;
  secure: boolean;
  // False when either setting is empty. The dashboard stays locked, and the bot runs as normal.
  ready: boolean;
};

export function readAdminSettings(): AdminSettings {
  const { username, password } = adminLoginSettings();
  return {
    username,
    password,
    secure: readAuthSettings().secure,
    ready: Boolean(username.trim() && password.trim()),
  };
}

const sha256 = (text: string) => createHash("sha256").update(text).digest();
const hashOf = (sessionId: string) => sha256(sessionId).toString("hex");

// Hashing first makes both sides the same length, so the comparison can't leak the length.
function sameSecret(a: string, b: string) {
  return timingSafeEqual(sha256(a), sha256(b));
}

// Only hashes are kept, with their expiry. A restart logs admins out.
const adminSessions = new Map<string, number>();

function createSession() {
  const now = Date.now();
  for (const [hash, expiresAt] of adminSessions) {
    if (expiresAt <= now) adminSessions.delete(hash);
  }
  // Maps keep their insertion order, so the first key is the oldest login.
  while (adminSessions.size >= MAX_SESSIONS) adminSessions.delete(adminSessions.keys().next().value!);
  const sessionId = randomBytes(32).toString("base64url");
  adminSessions.set(hashOf(sessionId), now + SESSION_MS);
  return sessionId;
}

function hasLoginCookie(request: Request) {
  const sessionId = readCookie(request, ADMIN_COOKIE);
  if (!sessionId) return false;
  const hash = hashOf(sessionId);
  const expiresAt = adminSessions.get(hash);
  if (expiresAt === undefined) return false;
  if (expiresAt > Date.now()) return true;
  adminSessions.delete(hash);
  return false;
}

// The one place that decides whether a request comes from the admin, and how. Only routes marked
// "admin-or-token" accept a token; everything else needs the password login.
export async function adminOf(
  request: Request,
  tokenAllowed = false,
  settings: AdminSettings = readAdminSettings(),
): Promise<Admin | null> {
  if (!settings.ready) return null;
  const header = request.headers.get("authorization");
  // A request with a token is judged on the token alone and its cookie is ignored. That's what
  // lets token requests skip the same-page check: another site can't add this header.
  if (header !== null) {
    if (!tokenAllowed) return null;
    const token = /^Bearer (lj_[A-Za-z0-9_-]{43})$/.exec(header.trim())?.[1];
    const name = token ? await tokenName(token) : null;
    return name === null ? null : { by: "token", name };
  }
  return hasLoginCookie(request) ? { by: "login" } : null;
}

// Changes made with a token go in the dashboard's log, with the token's name. The admin's own
// changes don't: a folder upload would fill the log with one line per clip.
export function logChange(admin: Admin, what: string) {
  if (admin.by === "token") console.log(`Admin token "${admin.name}" ${what}`);
}

function adminCookie(value: string, maxAgeSeconds: number, secure: boolean) {
  return `${ADMIN_COOKIE}=${value}; Max-Age=${maxAgeSeconds}; Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

// Wrong passwords per client: the times of recent failures.
const failures = new Map<string, number[]>();

function recentFailures(client: string, now: number) {
  const times = (failures.get(client) ?? []).filter((time) => time > now - FAILURE_WINDOW_MS);
  if (times.length > 0) failures.set(client, times);
  else failures.delete(client);
  return times;
}

// Cloudflare sets this header on everything through the tunnel. Without it, everyone shares one bucket.
function clientOf(request: Request) {
  const client = request.headers.get("cf-connecting-ip")?.trim().slice(0, 64);
  return client ? `ip:${client}` : SHARED_BUCKET;
}

// When the map is full of recent failures, new clients share a bucket. Dropping an old
// entry instead would let someone wipe their own failures by flooding the map.
function bucketFor(client: string, now: number) {
  if (failures.has(client) || failures.size < MAX_TRACKED_CLIENTS) return client;
  for (const key of failures.keys()) recentFailures(key, now);
  return failures.size < MAX_TRACKED_CLIENTS ? client : OVERFLOW_BUCKET;
}

// Seconds until this client may try again, or 0 if it may try now.
function refusedForSeconds(bucket: string, now: number) {
  const times = recentFailures(bucket, now);
  if (times.length < MAX_FAILURES) return 0;
  return Math.ceil((times[0]! + FAILURE_WINDOW_MS - now) / 1000);
}

function tooManyTries(seconds: number) {
  return privateJson({ error: "Too many wrong tries. Try again later." }, 429, { "retry-after": String(seconds) });
}

export async function login(request: Request, settings: AdminSettings = readAdminSettings()) {
  if (!settings.ready) return privateJson({ error: "Admin login isn't set up." }, 503);

  const client = clientOf(request);
  const earlyRefusal = refusedForSeconds(bucketFor(client, Date.now()), Date.now());
  if (earlyRefusal > 0) return tooManyTries(earlyRefusal);

  const body = (await readBody(request)) as { username?: unknown; password?: unknown } | null;
  if (typeof body?.username !== "string" || typeof body.password !== "string") {
    return privateJson({ error: "Bad request" }, 400);
  }

  // From here to the end nothing waits, so tries sent at the same moment can't slip past the count.
  const now = Date.now();
  const bucket = bucketFor(client, now);
  const refusal = refusedForSeconds(bucket, now);
  if (refusal > 0) return tooManyTries(refusal);

  // Both are always compared, so the timing can't show that the username alone was right.
  const usernameRight = sameSecret(body.username, settings.username);
  const passwordRight = sameSecret(body.password, settings.password);
  if (!usernameRight || !passwordRight) {
    failures.set(bucket, [...recentFailures(bucket, now), now]);
    return privateJson({ error: "Wrong username or password." }, 401);
  }

  failures.delete(bucket);
  const cookie = adminCookie(createSession(), SESSION_MS / 1000, settings.secure);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", "set-cookie": cookie } });
}

function logout(request: Request) {
  const sessionId = readCookie(request, ADMIN_COOKIE);
  if (sessionId) adminSessions.delete(hashOf(sessionId));
  const cookie = adminCookie("", 0, readAdminSettings().secure);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", "set-cookie": cookie } });
}

// The server has already checked that these POSTs come from our own page.
export const adminLoginRoutes: Route[] = [
  { method: "POST", path: "/dashboard/login", who: "anyone", handle: (request) => login(request) },
  { method: "POST", path: "/dashboard/logout", who: "anyone", handle: logout },
];
