import { adminLinks, page } from "./page";

// The admin's testing page: every chat the bot can read, sending as the bot, and voice controls.
// Messages are shown with textContent, so nothing a person types can run as code on the page.
// The controls stick to the bottom of the screen, because the page jumps down to the newest message.
export const testingPage = page({
  title: "Testing",
  links: adminLinks,
  current: "/dashboard/testing",
  css: `  #list > li { white-space: pre-wrap; }
  #form .form-control { flex: 1 1 12rem; width: auto; min-width: 0; }`,
  body: `<h1 class="fs-2xl mb-5">Testing</h1>
<p id="empty" class="fg-3">Waiting for messages...</p>
<ol id="list" class="list-group mb-5"></ol>
<form id="form" class="sticky-bottom card card-body bg-1 shadow" aria-label="Send and voice">
  <p id="error" class="alert theme-danger mb-0" role="alert" hidden></p>
  <div class="d-flex flex-wrap gap-2">
    <select id="channel" class="form-control" aria-label="Channel"></select>
    <input id="text" class="form-control" maxlength="2000" autocomplete="off" placeholder="Send a message as the bot" aria-label="Message">
    <button class="btn-solid theme-primary">Send</button>
  </div>
  <div class="d-flex flex-wrap gap-2">
    <select id="voiceChannel" class="form-control" aria-label="Voice channel"></select>
    <button type="button" id="voiceButton" class="btn-outline theme-primary">Join voice</button>
    <button type="button" id="playButton" class="btn-outline theme-primary" disabled>Play a clip</button>
  </div>
</form>`,
  script: `  const voiceBox = document.getElementById("voiceChannel");
  const voiceButton = document.getElementById("voiceButton");
  const playButton = document.getElementById("playButton");
  let voiceBusy = false;
  let inChannel = null;

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = false;
  }

  async function refreshVoice() {
    if (voiceBusy) return;
    const response = await fetch("/api/voice");
    const voice = await response.json();
    if (voiceBusy) return;
    if (voiceBox.options.length !== voice.channels.length) {
      const selected = voiceBox.value;
      voiceBox.replaceChildren(...voice.channels.map((c) => {
        const option = document.createElement("option");
        option.value = c.id;
        option.textContent = "🔊 " + c.name;
        return option;
      }));
      if (selected) voiceBox.value = selected;
    }
    inChannel = voice.current;
    if (inChannel) voiceBox.value = inChannel;
    voiceBox.disabled = Boolean(inChannel);
    voiceButton.textContent = inChannel ? "Leave voice" : "Join voice";
    voiceButton.disabled = !inChannel && voice.channels.length === 0;
    playButton.disabled = !inChannel;
  }

  playButton.addEventListener("click", async () => {
    playButton.disabled = true;
    errorBox.hidden = true;
    const response = await fetch("/api/voice/play", { method: "POST" }).catch(() => null);
    if (!response?.ok) showError("The bot couldn't play a clip.");
    playButton.disabled = !inChannel;
  });

  voiceButton.addEventListener("click", async () => {
    const leaving = Boolean(inChannel);
    voiceBusy = true;
    voiceButton.disabled = true;
    voiceButton.textContent = leaving ? "Leaving..." : "Joining...";
    errorBox.hidden = true;
    const response = await fetch(leaving ? "/api/voice/leave" : "/api/voice/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channelId: voiceBox.value }),
    }).catch(() => null);
    if (!response?.ok) showError(leaving ? "The bot couldn't leave the channel." : "The bot couldn't join the channel.");
    voiceBusy = false;
    await refreshVoice().catch(() => {});
    voiceButton.disabled = false;
  });

  refreshVoice().catch(() => {});
  setInterval(() => refreshVoice().catch(() => {}), 2000);

  const form = document.getElementById("form");
  const channelBox = document.getElementById("channel");
  const textBox = document.getElementById("text");
  const errorBox = document.getElementById("error");

  async function loadChannels() {
    const response = await fetch("/api/channels");
    for (const c of await response.json()) {
      const option = document.createElement("option");
      option.value = c.id;
      option.textContent = "#" + c.name;
      channelBox.append(option);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = textBox.value.trim();
    if (!text) return;
    errorBox.hidden = true;
    const response = await fetch("/api/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channelId: channelBox.value, text }),
    }).catch(() => null);
    if (response?.ok) {
      textBox.value = "";
    } else {
      errorBox.textContent = "The message wasn't sent. It's still in the box, so you can try again.";
      errorBox.hidden = false;
    }
  });

  loadChannels();

  const list = document.getElementById("list");
  const empty = document.getElementById("empty");
  const seen = new Set();

  function span(className, text) {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    return el;
  }

  async function refresh() {
    const response = await fetch("/api/messages");
    const messages = await response.json();
    const atBottom = innerHeight + scrollY >= document.body.scrollHeight - 40;
    for (const m of messages) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      const row = document.createElement("li");
      row.className = "list-group-item text-break";
      const meta = span("d-block fs-sm fg-3", "");
      meta.append(span("fw-semibold fg-primary", "#" + m.channel), " · ", span("fw-semibold fg-body", m.author), " · " + new Date(m.time).toLocaleTimeString());
      row.append(meta, document.createTextNode(m.text));
      list.append(row);
    }
    empty.hidden = seen.size > 0;
    if (atBottom) scrollTo(0, document.body.scrollHeight);
  }

  refresh();
  setInterval(() => refresh().catch(() => {}), 2000);`,
});
