import { z } from "zod";
import type { Route } from "../../feature";
import type { BotActions } from "../../bot-actions";
import { chatLines } from "../../logs/chat-log";
import { json, notFound } from "../respond";

// A message to post: some text, at most Discord's 2000 characters as .length counts them.
const message = z.object({
  channelId: z.string(),
  text: z
    .string()
    .trim()
    .min(1)
    .refine((text) => text.length <= 2000),
});

// Reading the chats and posting as the bot, from the testing page.
export function chatRoutes(actions: BotActions): Route[] {
  async function send(request: Request) {
    const form = message.safeParse(await request.json().catch(() => null));
    if (!form.success) return new Response("Bad request", { status: 400 });
    const { channelId, text } = form.data;
    const channels = await actions.listChannels();
    if (!channels.some((channel) => channel.id === channelId)) {
      return new Response("Unknown channel", { status: 400 });
    }
    try {
      await actions.send(channelId, text);
      return new Response(null, { status: 204 });
    } catch {
      return new Response("Discord refused the message", { status: 502 });
    }
  }

  return [
    { method: "POST", path: "/api/send", who: "admin", handle: send },
    { method: "ANY", path: "/api/send", who: "admin", handle: notFound },
    { method: "ANY", path: "/api/channels", who: "admin", handle: async () => json(await actions.listChannels()) },
    { method: "ANY", path: "/api/messages", who: "admin", handle: () => json(chatLines()) },
  ];
}
