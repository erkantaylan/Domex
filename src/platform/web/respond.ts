// The few ways the web server answers. Each route picks one, so the headers stay the same everywhere.

// JSON anyone may see, like the list of languages.
export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

// JSON about someone, or for the admin: never kept in a cache.
export function privateJson(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function html(body: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
}

// Sends the browser somewhere else, setting any cookies on the way.
export function redirect(location: string, cookies: string[] = []) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

// Done, with nothing to send back and nothing to keep in a cache. Sets any cookies on the way.
export function done(cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 204, headers });
}

export function notFound() {
  return new Response("Not found", { status: 404 });
}

export function methodNotAllowed() {
  return privateJson({ error: "Method not allowed" }, 405);
}
