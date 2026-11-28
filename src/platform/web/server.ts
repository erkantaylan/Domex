// The web server: the dashboard, the testing page, player login, and every feature's routes.
// Each route says who may call it, and this file is the only place that checks.
import type { Caller, Feature, Route } from "../feature";
import type { BotActions } from "../bot-actions";
import { webHost } from "../config";
import { adminLoginRoutes, adminOf } from "./admin-login";
import { adminTokenRoutes } from "./admin-tokens";
import { dashboardRoutes } from "./dashboard";
import { notLoggedInPlayer, playerLoginRoutes, playerOf } from "./player-login";
import { notFound, privateJson, redirect } from "./respond";
import { chatRoutes } from "./controllers/chat";
import { homeRoutes } from "./controllers/home";
import { logsRoutes } from "./controllers/logs";
import { voicePanelRoutes } from "./controllers/voice-panel";

// Other websites open in a browser can try to post here too, so anything that
// changes something must come from our own page, whichever address it's on.
function isFromOurPage(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// A route for the exact method wins. Otherwise an "ANY" route on the same path, otherwise nothing.
function findRoute(routes: Route[], method: string, path: string) {
  const onPath = routes.filter((route) => route.path === path);
  return onPath.find((route) => route.method === method) ?? onPath.find((route) => route.method === "ANY");
}

// Who is calling, or the answer to send back when they aren't allowed.
async function checkWho(route: Route, request: Request): Promise<Caller | Response> {
  if (route.who === "anyone") return { admin: null, player: null };
  if (route.who === "player") {
    const player = await playerOf(request);
    return player ? { admin: null, player } : notLoggedInPlayer();
  }
  const admin = await adminOf(request, route.who === "admin-or-token");
  if (admin) return { admin, player: null };
  // A page sends the browser to the dashboard's login. Anything else gets a plain refusal.
  return route.path.startsWith("/api/") ? privateJson({ error: "Not logged in" }, 401) : redirect("/dashboard");
}

// Answers one request from the route table. Exported so tests can call routes without a server.
export async function answer(routes: Route[], request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  const route = findRoute(routes, request.method, path);
  if (!route) return notFound();
  try {
    const caller = await checkWho(route, request);
    if (caller instanceof Response) return caller;
    return await route.handle(request, caller);
  } catch {
    // No error details: they could hold what was sent, or the values in a database query.
    console.error(`A request to ${route.method} ${route.path} failed.`);
    if (path.startsWith("/api/")) return privateJson({ error: "Something went wrong" }, 500);
    return new Response("Something went wrong", { status: 500 });
  }
}

// Two routes for the same method and path would quietly hide one of them, so stop at startup instead.
function checkForClashes(routes: Route[]) {
  const seen = new Set<string>();
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    if (seen.has(key)) throw new Error(`Two routes answer ${key}.`);
    seen.add(key);
  }
}

// The platform's own routes, then every feature's.
export function allRoutes(actions: BotActions, features: Feature[]): Route[] {
  const routes = [
    ...homeRoutes,
    ...dashboardRoutes(features),
    ...adminLoginRoutes,
    ...adminTokenRoutes,
    ...logsRoutes(features),
    ...playerLoginRoutes(),
    ...voicePanelRoutes(actions),
    ...chatRoutes(actions),
    ...features.flatMap((feature) => feature.routes ?? []),
  ];
  checkForClashes(routes);
  return routes;
}

export function startWebServer(port: number, actions: BotActions, features: Feature[]) {
  const routes = allRoutes(actions, features);
  // The server itself only listens on this computer. A tunnel can publish it.
  const server = Bun.serve({
    hostname: webHost(),
    port,
    // Joining voice can take up to 20 seconds, so don't cut the request off sooner.
    idleTimeout: 30,
    fetch(request) {
      // Agents with an admin token send no Origin, so a POST with an Authorization header may skip
      // this check. That's safe: adminOf ignores the cookie whenever that header is there, and
      // another site can't add the header without our CORS approval, which we never give.
      const hasToken = request.headers.has("authorization");
      if (request.method === "POST" && !hasToken && !isFromOurPage(request)) {
        return new Response("Forbidden", { status: 403 });
      }
      return answer(routes, request);
    },
  });
  console.log(`Chat page: http://127.0.0.1:${server.port}`);
  return server;
}
