import type { Route } from "../../../../../platform/feature";
import { privateJson } from "../../../../../platform/web/respond";
import { getHistory } from "../../../models/history";

// A player's own past games. Whose games comes only from the login, never from anything in the request.
export const historyRoutes: Route[] = [
  {
    method: "GET",
    path: "/api/history",
    who: "player",
    handle: async (_request, caller) => privateJson({ games: await getHistory(caller.player!.id) }),
  },
];
