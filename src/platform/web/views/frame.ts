import type { DashboardSection } from "../../feature";

// The dashboard's pages. They're kept apart from the public main page: the settings
// form is only ever sent to a logged-in admin, and its values come from the settings API.
// The style covers every section, the game's too, so the page looks the same as before sections.
export const head = (title: string) => `<!doctype html>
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
  .problem { display: block; color: var(--error); }
  .problem:empty { display: none; }
  select, input, button { font: inherit; padding: 8px; color: var(--text); background: transparent; border: 1px solid var(--line); border-radius: 6px; }
  option { color: #1d1d1b; background: #fff; }
  .field select, .field input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; }
  button { cursor: pointer; border-color: var(--accent); color: var(--accent); font-weight: 600; }
  button:disabled { cursor: default; opacity: .6; }
  [hidden] { display: none !important; }
  #note { margin: 0 0 12px; color: var(--muted); }
  #summary { padding: 12px 0; border-top: 1px solid var(--line); }
  #status { margin: 8px 0 0; color: var(--accent); font-weight: 600; }
  #error { margin: 8px 0 0; color: var(--error); }
  #logsSection, #uploadSection, #tokensSection { margin-top: 24px; padding-top: 12px; border-top: 1px solid var(--line); }
  #clipFolder { width: 100%; box-sizing: border-box; margin-top: 8px; }
  #uploadStatus { margin: 8px 0 0; font-weight: 600; overflow-wrap: anywhere; }
  h2 { font-size: 1.1rem; margin: 0 0 4px; }
  #clipCount { margin: 0 0 8px; font-weight: 600; }
  #clipCount.none { color: var(--error); }
  #logs { max-height: 50vh; overflow-y: auto; font: 13px/1.4 ui-monospace, monospace; }
  .log { padding: 6px 0; border-top: 1px solid var(--line); white-space: pre-wrap; overflow-wrap: anywhere; }
  .log.bad { color: var(--error); }
  .log time { display: block; color: var(--muted); }
  #tokenForm { display: flex; gap: 8px; margin-top: 8px; }
  #tokenName { flex: 1; min-width: 0; }
  #newToken { margin-top: 12px; padding: 12px 0; border-top: 1px solid var(--line); }
  #newToken > div { display: flex; gap: 8px; margin-top: 4px; }
  #newTokenValue { flex: 1; min-width: 0; }
  #copyStatus { margin: 8px 0 0; color: var(--accent); font-weight: 600; }
  #copyStatus:empty, #tokenError:empty { display: none; }
  #tokenError { margin: 8px 0 0; color: var(--error); }
  #tokenList { margin-top: 12px; }
  .token { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0; border-top: 1px solid var(--line); }
  .token > div { min-width: 0; overflow-wrap: anywhere; }
  .token strong { display: block; }
</style>
<p class="source"><a href="https://github.com/erkantaylan/Domex" target="_blank" rel="noopener">GitHub</a></p>
`;

// The logout button in the title bar. A failed logout shows in the timings section's error line,
// through its showError, as it did before the page was built from sections.
const logoutScript = `  document.getElementById("logout").addEventListener("click", async (event) => {
    event.target.disabled = true;
    const response = await fetch("/dashboard/logout", { method: "POST" }).catch(() => null);
    event.target.disabled = false;
    if (response?.ok) location.reload();
    else showError("Couldn't log out. Please try again.");
  });`;

// The title bar, then each section's HTML, then one script with each section's part in the same order.
export function framePage(sections: DashboardSection[]) {
  const scripts = sections.flatMap((section) => (section.script ? [section.script] : []));
  return `${head("Dashboard")}<div id="top">
  <h1>Dashboard</h1>
  <p><a href="/dashboard/testing">Testing page</a></p>
  <button type="button" id="logout">Log out</button>
</div>
${sections.map((section) => section.html).join("\n")}
<script>
${[logoutScript, ...scripts].join("\n\n")}
</script>
</html>`;
}
