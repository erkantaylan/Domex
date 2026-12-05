import type { Route } from "../../../../../platform/feature";
import { privateJson } from "../../../../../platform/web/respond";
import { getHistory } from "../../../application/history";
import type { HistoryRepository } from "../../../application/ports";

// A player's own past games. Whose games comes only from the login, never from anything in the request.
export function historyRoutes(history: HistoryRepository): Route[] {
  return [
    {
      method: "GET",
      path: "/api/history",
      who: "player",
      handle: async (_request, caller) => privateJson({ games: await getHistory(history, caller.player!.id) }),
    },
  ];
}
