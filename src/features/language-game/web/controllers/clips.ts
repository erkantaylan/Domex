import type { Caller, Route } from "../../../../platform/feature";
import { logChange } from "../../../../platform/web/admin-login";
import { methodNotAllowed, privateJson } from "../../../../platform/web/respond";
import { checkClipNames, listClipPaths, looksLikeMp3, MAX_CLIP_BYTES, saveClip } from "../../models/clips";

// The clip upload on the dashboard: the list of clips already there, and one MP3 at a time.
async function list() {
  return privateJson({ paths: await listClipPaths() });
}

async function upload(request: Request, caller: Caller) {
  const { searchParams } = new URL(request.url);
  const problem = checkClipNames(searchParams.get("language") ?? "", searchParams.get("name") ?? "");
  if (problem) return privateJson({ error: problem }, 400);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);
  if (!looksLikeMp3(bytes)) return privateJson({ error: "That isn't an MP3 file" }, 400);

  await saveClip(searchParams.get("language")!, searchParams.get("name")!, bytes);
  logChange(caller.admin!, `uploaded the clip ${searchParams.get("language")}/${searchParams.get("name")}.`);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export const clipRoutes: Route[] = [
  { method: "GET", path: "/api/admin/clips", who: "admin-or-token", handle: list },
  { method: "POST", path: "/api/admin/clips", who: "admin-or-token", handle: upload },
  { method: "ANY", path: "/api/admin/clips", who: "admin-or-token", handle: methodNotAllowed },
];
