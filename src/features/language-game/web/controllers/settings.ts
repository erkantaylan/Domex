import type { Caller, Route } from "../../../../platform/feature";
import { logChange } from "../../../../platform/web/admin-login";
import { readBody } from "../../../../platform/web/read-body";
import { methodNotAllowed, privateJson } from "../../../../platform/web/respond";
import { checkSettings, loadSettings, saveSettings } from "../../models/settings";

// The game timings on the dashboard. An agent with an admin token may read and save them too.
async function show() {
  return privateJson({ settings: await loadSettings() });
}

async function save(request: Request, caller: Caller) {
  const checked = checkSettings(await readBody(request));
  if (!checked.ok) return privateJson({ errors: checked.errors }, 400);
  await saveSettings(checked.settings);
  logChange(caller.admin!, "saved the game timings.");
  return privateJson({ settings: checked.settings });
}

export const settingsRoutes: Route[] = [
  { method: "GET", path: "/api/admin/settings", who: "admin-or-token", handle: show },
  { method: "POST", path: "/api/admin/settings", who: "admin-or-token", handle: save },
  { method: "ANY", path: "/api/admin/settings", who: "admin-or-token", handle: methodNotAllowed },
];
