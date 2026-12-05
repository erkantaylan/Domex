import { z } from "zod";
import type { Caller, Route } from "../../../../../platform/feature";
import { logChange } from "../../../../../platform/web/admin-login";
import { done, methodNotAllowed, privateJson } from "../../../../../platform/web/respond";
import { listClipPaths, uploadClip } from "../../../application/clips";
import type { ClipFiles, ClipRepository } from "../../../application/ports";
import { checkClipNames, looksLikeMp3, MAX_CLIP_BYTES } from "../../../domain/clips";

// The clip upload on the dashboard: the list of clips already there, and one MP3 at a time.

// Where the clip goes: ?language=Tagalog&name=clip.mp3. A missing part reads as empty, and
// checkClipNames refuses it like any other bad name.
const uploadQuery = z.object({ language: z.string().catch(""), name: z.string().catch("") });

async function upload(ports: ClipPorts, request: Request, caller: Caller) {
  const params = new URL(request.url).searchParams;
  const { language, name } = uploadQuery.parse({ language: params.get("language"), name: params.get("name") });
  const problem = checkClipNames(language, name);
  if (problem) return privateJson({ error: problem }, 400);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_CLIP_BYTES) return privateJson({ error: "File too big" }, 413);
  if (!looksLikeMp3(bytes)) return privateJson({ error: "That isn't an MP3 file" }, 400);

  await uploadClip(ports, language, name, bytes);
  logChange(caller.admin!, `uploaded the clip ${language}/${name}.`);
  return done();
}

type ClipPorts = { clips: ClipRepository; files: ClipFiles };

export function clipRoutes(ports: ClipPorts): Route[] {
  return [
    { method: "GET", path: "/api/admin/clips", who: "admin-or-token", handle: async () => privateJson({ paths: await listClipPaths(ports.clips) }) },
    { method: "POST", path: "/api/admin/clips", who: "admin-or-token", handle: (request, caller) => upload(ports, request, caller) },
    { method: "ANY", path: "/api/admin/clips", who: "admin-or-token", handle: methodNotAllowed },
  ];
}
