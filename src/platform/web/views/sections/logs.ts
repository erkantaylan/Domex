import type { DashboardSection } from "../../../feature";

// The bot's recent log, with the numbers features add to it, like the game's clip count.
export const logsSection: DashboardSection = {
  css: `  #logs { max-height: 50vh; }
  #logs > li { white-space: pre-wrap; }`,
  html: `<section id="logsSection" class="card">
<div class="card-body">
  <h2 class="fs-xl mb-0">What happened</h2>
  <p id="clipCount" class="fw-semibold mb-0" role="status"></p>
  <p class="fg-2 mb-0">The bot's recent log, newest first. It starts again when the bot restarts.</p>
  <ol id="logs" class="list-group overflow-y-auto font-monospace fs-sm mb-0"></ol>
</div>
</section>`,
  script: `  const clipCount = document.getElementById("clipCount");
  const logsBox = document.getElementById("logs");

  async function loadLogs() {
    const response = await fetch("/api/admin/logs").catch(() => null);
    if (!response?.ok) {
      clipCount.textContent = "Couldn't load the log.";
      return;
    }
    const { logs, languages, clips } = await response.json();
    clipCount.textContent = clips === 0
      ? "No clips imported, so games can't start."
      : clips + " clips in " + languages + " languages.";
    clipCount.className = clips === 0 ? "fw-semibold fg-danger mb-0" : "fw-semibold mb-0";
    logsBox.replaceChildren(...logs.reverse().map((entry) => {
      const row = document.createElement("li");
      row.className = "list-group-item text-break";
      const time = document.createElement("time");
      time.className = "d-block fg-3";
      time.textContent = new Date(entry.time).toLocaleString();
      row.append(time);
      // An error is a tinted badge with the word in it, as well as red text.
      if (entry.level === "error") {
        const badge = document.createElement("span");
        badge.className = "badge badge-subtle theme-danger me-2";
        badge.textContent = "Error";
        const text = document.createElement("span");
        text.className = "fg-danger";
        text.textContent = entry.text;
        row.append(badge, text);
      } else {
        row.append(entry.text);
      }
      return row;
    }));
  }

  loadLogs();
  setInterval(loadLogs, 5000);`,
};
