import type { Feature, Route } from "../../feature";
import { recentLogs } from "../../logs/logs";
import { methodNotAllowed, privateJson } from "../respond";

// The bot's recent log for the dashboard, plus each feature's numbers, like the game's clip count.
export function logsRoutes(features: Feature[]): Route[] {
  async function logs() {
    const stats = await Promise.all(features.map((feature) => feature.stats?.() ?? {}));
    return privateJson(Object.assign({ logs: recentLogs() }, ...stats));
  }

  return [
    { method: "GET", path: "/api/admin/logs", who: "admin-or-token", handle: logs },
    { method: "ANY", path: "/api/admin/logs", who: "admin-or-token", handle: methodNotAllowed },
  ];
}
