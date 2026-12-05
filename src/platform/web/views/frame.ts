import type { DashboardSection } from "../../feature";
import { adminLinks, page } from "./page";

// The dashboard's page. It's kept apart from the public main page: the settings form is only
// ever sent to a logged-in admin, and its values come from the settings API.
// Each section is a card, and brings its own CSS, added after the shared rules.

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
export function framePage(sections: DashboardSection[]) {
  const css = sections.flatMap((section) => (section.css ? [section.css] : [])).join("\n");
  const scripts = sections.flatMap((section) => (section.script ? [section.script] : []));
  return page({
    title: "Dashboard",
    links: adminLinks,
    current: "/dashboard",
    css,
    body: `<div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-5">
  <h1 class="fs-2xl mb-0">Dashboard</h1>
  <button type="button" id="logout" class="btn-outline theme-secondary">Log out</button>
</div>
<div id="frameError" class="alert theme-danger mb-5" role="alert" hidden></div>
<div class="vstack gap-7">
${sections.map((section) => section.html).join("\n")}
</div>`,
    script: [logoutScript, ...scripts].join("\n\n"),
  });
}
