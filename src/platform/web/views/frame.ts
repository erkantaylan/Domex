import type { DashboardSection } from "../../feature";

// The dashboard's pages. They're kept apart from the public main page: the settings
// form is only ever sent to a logged-in admin, and its values come from the settings API.
// The style here is the shared base. Each section brings its own CSS, added after it.
export const head = (title: string, css = "") => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f6f4; --text: #1d1d1b; --muted: #6b6b66; --line: #ddddd8; --accent: #2f7d4f; --error: #c0392b; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1b1c1a; --text: #ecece8; --muted: #a0a09a; --line: #333431; --accent: #6cc48f; --error: #e8796c; } }
  body { margin: 0 auto; max-width: 480px; padding: 16px; background: var(--bg); color: var(--text); font: 16px/1.45 system-ui, sans-serif; }
  h1 { font-size: 1.3rem; margin: 0 0 12px; }
  .source { margin: 0 0 8px; font-size: .85rem; }
  #top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
  #top h1 { margin: 0; }
  .field { display: block; padding: 12px 0; border-top: 1px solid var(--line); }
  .field > span:first-child { display: block; font-weight: 600; }
  .hint { display: block; font-size: .85rem; color: var(--muted); }
  select, input, button { font: inherit; padding: 8px; color: var(--text); background: transparent; border: 1px solid var(--line); border-radius: 6px; }
  option { color: #1d1d1b; background: #fff; }
  .field select, .field input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; }
  button { cursor: pointer; border-color: var(--accent); color: var(--accent); font-weight: 600; }
  button:disabled { cursor: default; opacity: .6; }
  [hidden] { display: none !important; }
  #error { margin: 8px 0 0; color: var(--error); }
  #frameError { margin: 0 0 12px; color: var(--error); }
  /* A section in a <section> tag starts with a line above it, like the clips, tokens and log. */
  section { margin-top: 24px; padding-top: 12px; border-top: 1px solid var(--line); }
  h2 { font-size: 1.1rem; margin: 0 0 4px; }
${css}</style>
<p class="source"><a href="https://github.com/erkantaylan/Domex" target="_blank" rel="noopener">GitHub</a></p>
`;

// The logout button in the title bar. A failed logout shows in the frame's own error line, under the title bar.
const logoutScript = `  const frameError = document.getElementById("frameError");

  function showFrameError(text) {
    frameError.textContent = text;
    frameError.hidden = false;
  }

  document.getElementById("logout").addEventListener("click", async (event) => {
    event.target.disabled = true;
    frameError.hidden = true;
    const response = await fetch("/dashboard/logout", { method: "POST" }).catch(() => null);
    event.target.disabled = false;
    if (response?.ok) location.reload();
    else showFrameError("Couldn't log out. Please try again.");
  });`;

// The title bar, then each section's HTML, then one script with each section's part in the same order.
// Each section's CSS goes into the page's style, in the same order, after the shared base.
export function framePage(sections: DashboardSection[]) {
  const css = sections.flatMap((section) => (section.css ? [`${section.css}\n`] : [])).join("");
  const scripts = sections.flatMap((section) => (section.script ? [section.script] : []));
  return `${head("Dashboard", css)}<div id="top">
  <h1>Dashboard</h1>
  <p><a href="/dashboard/testing">Testing page</a></p>
  <button type="button" id="logout">Log out</button>
</div>
<p id="frameError" role="alert" hidden></p>
${sections.map((section) => section.html).join("\n")}
<script>
${[logoutScript, ...scripts].join("\n\n")}
</script>
</html>`;
}
