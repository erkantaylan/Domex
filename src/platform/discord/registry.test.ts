import { expect, spyOn, test } from "bun:test";
import { SlashCommandBuilder, type Interaction, type Message } from "discord.js";
import type { Feature } from "../feature";
import { chatLines } from "../logs/chat-log";
import { buttonPrefix, createRegistry } from "./registry";

// Discord swapped for plain objects: just the fields the registry reads.
const command = (name: string, calls: string[]) => ({
  data: new SlashCommandBuilder().setName(name).setDescription(`The ${name} command`),
  run: async () => void calls.push(`/${name}`),
});

const slash = (commandName: string, cached = true) =>
  ({
    commandName,
    inCachedGuild: () => cached,
    isChatInputCommand: () => true,
    isButton: () => false,
  }) as unknown as Interaction;

const click = (customId: string) =>
  ({
    customId,
    inCachedGuild: () => true,
    isChatInputCommand: () => false,
    isButton: () => true,
  }) as unknown as Interaction;

let nextId = 0;
const message = (text: string, { bot = false, guildId = "g1" as string | null } = {}) =>
  ({
    id: `registry-test-${nextId++}`,
    guildId,
    channelId: "c1",
    channel: { name: "general" },
    member: null,
    author: { bot, username: "someone", id: "u1" },
    content: text,
    attachments: { size: 0 },
    createdTimestamp: Date.now(),
  }) as unknown as Message;

test("the part before the first colon is the button prefix", () => {
  expect(buttonPrefix("easy:12:3")).toBe("easy");
  expect(buttonPrefix("lobby:join")).toBe("lobby");
  expect(buttonPrefix("plain")).toBe("plain");
});

test("slash commands go to the feature that owns them", async () => {
  const calls: string[] = [];
  const registry = createRegistry([
    { name: "a", commands: [command("ping", calls)] },
    { name: "b", commands: [command("game", calls)] },
  ]);
  await registry.routeInteraction(slash("game"));
  await registry.routeInteraction(slash("ping"));
  await registry.routeInteraction(slash("unknown"));
  await registry.routeInteraction(slash("ping", false));
  expect(calls).toEqual(["/game", "/ping"]);
});

test("every feature's commands are registered together, in order", () => {
  const registry = createRegistry([
    { name: "a", commands: [command("ping", [])] },
    { name: "b", commands: [command("game", [])] },
  ]);
  expect(registry.commandData().map((data) => data.name)).toEqual(["ping", "game"]);
});

test("buttons go to the feature that owns their prefix", async () => {
  const calls: string[] = [];
  const registry = createRegistry([
    { name: "a", buttons: [{ prefix: "easy", run: async (i) => void calls.push(`easy ${i.customId}`) }] },
    { name: "b", buttons: [{ prefix: "lobby", run: async (i) => void calls.push(`lobby ${i.customId}`) }] },
  ]);
  await registry.routeInteraction(click("easy:12:3"));
  await registry.routeInteraction(click("lobby:join"));
  await registry.routeInteraction(click("easyish:1"));
  expect(calls).toEqual(["easy easy:12:3", "lobby lobby:join"]);
});

test("a failing handler is logged, not thrown", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const registry = createRegistry([
    {
      name: "a",
      commands: [
        {
          data: new SlashCommandBuilder().setName("boom").setDescription("Fails"),
          run: async () => {
            throw new Error("no");
          },
        },
      ],
    },
  ]);
  await registry.routeInteraction(slash("boom"));
  expect(errors).toHaveBeenCalled();
  errors.mockRestore();
});

test("two features with the same command name stop the bot", () => {
  expect(() =>
    createRegistry([
      { name: "a", commands: [command("ping", [])] },
      { name: "b", commands: [command("ping", [])] },
    ]),
  ).toThrow('Two features want the command /ping: "a" and "b".');
});

test("two features with the same button prefix stop the bot", () => {
  const run = async () => {};
  expect(() =>
    createRegistry([
      { name: "a", buttons: [{ prefix: "easy", run }] },
      { name: "b", buttons: [{ prefix: "easy", run }] },
    ]),
  ).toThrow('Two features want the button prefix "easy:": "a" and "b".');
  expect(() => createRegistry([{ name: "a", buttons: [{ prefix: "a:b", run }] }])).toThrow("bad button prefix");
});

test("chat goes to the log first, then only to features that want it, never from bots or DMs", () => {
  const heard: string[] = [];
  const features: Feature[] = [
    { name: "deaf", commands: [command("ping", [])] },
    { name: "listener", onMessage: (m) => void heard.push(m.content) },
  ];
  const registry = createRegistry(features);
  const before = chatLines().length;

  registry.routeMessage(message("hello"));
  registry.routeMessage(message("from a bot", { bot: true }));
  registry.routeMessage(message("a DM", { guildId: null }));

  expect(heard).toEqual(["hello"]);
  const logged = chatLines().slice(before).map((line) => line.text);
  expect(logged).toEqual(["hello", "from a bot", "a DM"]);
});

test("a feature that throws on a message doesn't stop the others", () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const heard: string[] = [];
  const registry = createRegistry([
    {
      name: "broken",
      onMessage: () => {
        throw new Error("no");
      },
    },
    { name: "fine", onMessage: (m) => void heard.push(m.content) },
  ]);
  registry.routeMessage(message("hi"));
  expect(heard).toEqual(["hi"]);
  errors.mockRestore();
});
