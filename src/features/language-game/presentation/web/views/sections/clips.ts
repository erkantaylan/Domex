import type { DashboardSection } from "../../../../../../platform/feature";

// Uploading a folder of clips, one MP3 at a time, skipping the ones already on the server.
export const clipsSection: DashboardSection = {
  html: `<section id="uploadSection" class="card">
<div class="card-body">
  <h2 class="fs-xl mb-0">Upload clips</h2>
  <div class="form-field">
    <label class="form-label" for="clipFolder">Clips folder</label>
    <input id="clipFolder" class="form-control" type="file" webkitdirectory multiple aria-describedby="clipFolderHint">
    <small class="form-text" id="clipFolderHint">Pick a folder that has one folder per language, with MP3 files inside. Clips already on the server are skipped, so you can run it again if it stops. Keep this page open while it runs.</small>
  </div>
  <p id="uploadStatus" class="fw-semibold text-break mb-0" role="status"></p>
</div>
</section>`,
  script: `  const clipFolder = document.getElementById("clipFolder");
  const uploadStatus = document.getElementById("uploadStatus");

  // Sends one clip, trying again if the connection drops. Returns whether it worked.
  async function uploadClip({ file, language, name }) {
    const query = "?language=" + encodeURIComponent(language) + "&name=" + encodeURIComponent(name);
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch("/api/admin/clips" + query, { method: "POST", body: file }).catch(() => null);
      if (response?.ok) return true;
      if (response?.status === 401) return false;
      if (response && response.status < 500) return false;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
    return false;
  }

  clipFolder.addEventListener("change", async () => {
    clipFolder.disabled = true;
    uploadStatus.textContent = "Checking what's already on the server...";
    const existing = await fetch("/api/admin/clips").then((r) => r.ok ? r.json() : null).catch(() => null);
    if (!existing) {
      uploadStatus.textContent = "Couldn't check the server. Reload the page and try again.";
      clipFolder.disabled = false;
      return;
    }
    const known = new Set(existing.paths);

    const picked = [...clipFolder.files].flatMap((file) => {
      const parts = file.webkitRelativePath.split("/");
      const name = parts.at(-1);
      const language = parts.at(-2);
      if (parts.length < 3 || !name.toLowerCase().endsWith(".mp3") || language === "The apple is red") return [];
      return [{ file, language, name }];
    });
    const queue = picked.filter((clip) => !known.has("assets/" + clip.language + "/" + clip.name));
    const skipped = picked.length - queue.length;
    let sent = 0;
    const failed = [];

    function show(done) {
      uploadStatus.textContent = (done ? "Finished: " : "Uploading: ")
        + sent + " of " + queue.length + " sent, " + skipped + " already there, " + failed.length + " failed."
        + (failed.length ? " Failed: " + failed.slice(0, 5).join(", ") + (failed.length > 5 ? "..." : "") : "");
    }

    // Three at a time keeps it quick without flooding the server.
    async function worker() {
      for (let clip = remaining.shift(); clip; clip = remaining.shift()) {
        if (await uploadClip(clip)) sent++;
        else failed.push(clip.name);
        show(false);
      }
    }
    const remaining = [...queue];
    show(false);
    await Promise.all([worker(), worker(), worker()]);
    show(true);
    clipFolder.value = "";
    clipFolder.disabled = false;
    loadLogs();
  });`,
};
