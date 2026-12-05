import { z } from "zod";
import type { Route } from "../../feature";
import type { BotActions } from "../../bot-actions";
import { html, json, notFound } from "../respond";
import { testingPage } from "../views/testing";

const joinForm = z.object({ channelId: z.string() });

// The admin's testing page and its voice buttons. The bot actions refuse while a feature holds voice.
export function voicePanelRoutes(actions: BotActions): Route[] {
  async function join(request: Request) {
    const form = joinForm.safeParse(await request.json().catch(() => null));
    const voiceChannels = await actions.listVoiceChannels();
    if (!form.success || !voiceChannels.some((channel) => channel.id === form.data.channelId)) {
      return new Response("Unknown channel", { status: 400 });
    }
    try {
      await actions.joinVoice(form.data.channelId);
      return new Response(null, { status: 204 });
    } catch (error) {
      console.error("Voice join failed:", error);
      return new Response("Couldn't join", { status: 502 });
    }
  }

  function leave() {
    actions.leaveVoice();
    return new Response(null, { status: 204 });
  }

  async function play() {
    try {
      await actions.playClip();
      return new Response(null, { status: 204 });
    } catch (error) {
      console.error("Play failed:", error);
      return new Response("Couldn't play", { status: 502 });
    }
  }

  return [
    {
      method: "GET",
      path: "/dashboard/testing",
      who: "admin",
      handle: () => html(testingPage, 200, { "cache-control": "no-store" }),
    },
    {
      method: "ANY",
      path: "/api/voice",
      who: "admin",
      handle: async () => json({ channels: await actions.listVoiceChannels(), current: actions.currentVoiceChannelId() }),
    },
    { method: "POST", path: "/api/voice/join", who: "admin", handle: join },
    { method: "POST", path: "/api/voice/leave", who: "admin", handle: leave },
    { method: "POST", path: "/api/voice/play", who: "admin", handle: play },
    // Other methods still need the admin, then find nothing.
    { method: "ANY", path: "/api/voice/join", who: "admin", handle: notFound },
    { method: "ANY", path: "/api/voice/leave", who: "admin", handle: notFound },
    { method: "ANY", path: "/api/voice/play", who: "admin", handle: notFound },
  ];
}
