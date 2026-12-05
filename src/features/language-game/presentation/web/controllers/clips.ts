import { z } from "zod";
import type { Caller, Route } from "../../../../../platform/feature";
import { logChange } from "../../../../../platform/web/admin-login";
import { done, methodNotAllowed, privateJson } from "../../../../../platform/web/respond";
import { checkClipNames, listClipPaths, looksLikeMp3, MAX_CLIP_BYTES, saveClip } from "../../../models/clips";

// The clip upload on the dashboard: the list of clips already there, and one MP3 at a time.
async function list() {
  return privateJson({ paths: await listClipPaths() });
}

// Where the clip goes: ?language=Tagalog&name=clip.mp3. A missing part reads as empty, and
// checkClipNames refuses it like any other bad name.
const uploadQuery = z.object({ language: z.string().catch(""), name: z.string().catch("") });

async function upload(request: Request, caller: Caller) {
  const params = new URL(request.url).searchParams;
  const { language, name } = uploadQuery.parse({ language: params.get("language"), name: params.get("name") });
  const problem = checkClipNames(language, name);
  if (problem) return privateJson({ error: problem }, 400);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);
  if (!looksLikeMp3(bytes)) return privateJson({ error: "That isn't an MP3 file" }, 400);

  await saveClip(language, name, bytes);
  logChange(caller.admin!, `uploaded the clip ${language}/${name}.`);
  return done();
}

export const clipRoutes: Route[] = [
  { method: "GET", path: "/api/admin/clips", who: "admin-or-token", handle: list },
  { method: "POST", path: "/api/admin/clips", who: "admin-or-token", handle: upload },
  { method: "ANY", path: "/api/admin/clips", who: "admin-or-token", handle: methodNotAllowed },
];
