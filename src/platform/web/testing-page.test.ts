import { afterAll, beforeAll, expect, test } from "bun:test";
import { startWebServer } from "./server";
import type { BotActions } from "../bot-actions";
import type { Feature } from "../feature";
import { addLog, recentLogs } from "../logs/logs";

// The chat and voice controls are for the admin only, with Discord swapped out here.
const calls: string[] = [];
const actions: BotActions = {
  listChannels: async () => [{ id: "c1", name: "general" }],
  send: async () => void calls.push("send"),
  listVoiceChannels: async () => [{ id: "v1", name: "voice" }],
  currentVoiceChannelId: () => null,
  joinVoice: async () => void calls.push("join"),
  leaveVoice: () => void calls.push("leave"),
  playClip: async () => void calls.push("play"),
};

const saved = { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD };
// Stands in for the game, which adds its clip count to the log answer.
const counting: Feature = { name: "counting", stats: async () => ({ languages: 0, clips: 0 }) };

let server: ReturnType<typeof startWebServer>;
let base = "";

const post = (path: string, body: unknown, cookie = "") =>
  fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { origin: base, "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });

beforeAll(() => {
  process.env.ADMIN_USERNAME = "test-admin";
  process.env.ADMIN_PASSWORD = "test-password";
  server = startWebServer(0, actions, [counting]);
  base = `http://127.0.0.1:${server.port}`;
});

afterAll(() => {
  server.stop(true);
  process.env.ADMIN_USERNAME = saved.username;
  process.env.ADMIN_PASSWORD = saved.password;
});

// That the languages list is still public is checked with the game, in features/language-game/presentation/web/languages.test.ts.
test("the public page has no chat or voice controls, and still has the languages", async () => {
  const page = await (await fetch(base + "/")).text();
  expect(page).toContain("languageSearch");
  expect(page).toContain("Log in with Discord");
  for (const hidden of ["Send a message", "voiceButton", "/api/messages", "/api/send", "/api/voice"]) {
    expect(page).not.toContain(hidden);
  }
});

test("logged out, nothing from the testing page is reachable", async () => {
  const page = await fetch(base + "/dashboard/testing", { redirect: "manual" });
  expect(page.status).toBe(302);
  expect(page.headers.get("location")).toBe("/dashboard");
  expect(await page.text()).not.toContain("Send a message");

  for (const path of ["/api/messages", "/api/channels", "/api/voice"]) {
    expect((await fetch(base + path)).status).toBe(401);
  }
  const body = { channelId: "c1", text: "hello" };
  for (const path of ["/api/send", "/api/voice/join", "/api/voice/leave", "/api/voice/play"]) {
    expect((await post(path, body)).status).toBe(401);
  }
  expect(calls).toEqual([]);
});

test("a Discord login cookie doesn't open the testing page", async () => {
  const cookie = "lj_session=not-an-admin; session=not-an-admin";
  expect((await fetch(base + "/api/messages", { headers: { cookie } })).status).toBe(401);
});

test("the log only reaches the admin, and secrets are removed from it", async () => {
  expect((await fetch(base + "/api/admin/logs")).status).toBe(401);

  const fakeToken = "abcdefghijklmnopqrstuvwxyz.abcdef.abcdefghijklmnopqrstuvwxyz1234567";
  process.env.ADMIN_PASSWORD = "test-password";
  addLog("error", ["Failed:", "test-password", fakeToken, "postgres://user:hunter22@db/x", new Error("kept message")]);
  const text = recentLogs().at(-1)!.text;
  expect(text).not.toContain("test-password");
  expect(text).not.toContain(fakeToken);
  expect(text).not.toContain("hunter22");
  expect(text).toContain("kept message");

  const login = await post("/dashboard/login", { username: "test-admin", password: "test-password" });
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const response = await fetch(base + "/api/admin/logs", { headers: { cookie } });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { logs: { text: string }[]; clips: number; languages: number };
  expect(body.logs.at(-1)!.text).toContain("kept message");
  expect(typeof body.clips).toBe("number");
  expect(typeof body.languages).toBe("number");
});

test("logged in as admin, the testing page and its controls work", async () => {
  const login = await post("/dashboard/login", { username: "test-admin", password: "test-password" });
  expect(login.status).toBe(204);
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  const page = await fetch(base + "/dashboard/testing", { headers: { cookie } });
  expect(page.status).toBe(200);
  expect(await page.text()).toContain("Send a message");

  expect((await fetch(base + "/api/messages", { headers: { cookie } })).status).toBe(200);
  expect((await post("/api/send", { channelId: "c1", text: "hello" }, cookie)).status).toBe(204);
  expect((await post("/api/voice/play", {}, cookie)).status).toBe(204);
  expect(calls).toEqual(["send", "play"]);
});
