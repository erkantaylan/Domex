import { z } from "zod";
import type { Caller, Route } from "../../../../../platform/feature";
import { logChange } from "../../../../../platform/web/admin-login";
import { readBody } from "../../../../../platform/web/read-body";
import { methodNotAllowed, privateJson } from "../../../../../platform/web/respond";
import {
  ANSWERS_OPEN_CHOICES,
  loadSettings,
  saveSettings,
  SECONDS_LIMITS,
  TIMER_START_CHOICES,
  type GameSettings,
} from "../../../models/settings";

// The game timings on the dashboard. An agent with an admin token may read and save them too.

// A whole number of seconds within the setting's limits. Every problem gets the same sentence,
// the one the dashboard shows next to the field.
function seconds(name: keyof typeof SECONDS_LIMITS) {
  const { min, max } = SECONDS_LIMITS[name];
  const problem = `Use a whole number from ${min} to ${max}.`;
  return z.int({ error: problem }).min(min, problem).max(max, problem);
}

function choice<const T extends readonly [string, ...string[]]>(values: T) {
  return z.enum(values, { error: `Choose ${values.join(" or ")}.` });
}

// Every setting is required, and nothing else is allowed.
const settingsForm = z.strictObject(
  {
    countdownSeconds: seconds("countdownSeconds"),
    answersOpen: choice(ANSWERS_OPEN_CHOICES),
    answerSeconds: seconds("answerSeconds"),
    timerStart: choice(TIMER_START_CHOICES),
  },
  {
    error: (issue) => (issue.code === "unrecognized_keys" ? "Unknown setting." : "Send the settings as an object."),
  },
);

export type SettingsCheck = { ok: true; settings: GameSettings } | { ok: false; errors: Record<string, string> };

// The server's own check of what the dashboard sends. Each problem is filed under its setting's
// name, so the page can show it next to that field. A problem with the whole form goes under "form".
export function checkSettings(input: unknown): SettingsCheck {
  const parsed = settingsForm.safeParse(input);
  if (parsed.success) return { ok: true, settings: parsed.data };
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    errors[typeof field === "string" ? field : "form"] = issue.message;
  }
  return { ok: false, errors };
}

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
