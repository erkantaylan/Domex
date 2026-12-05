// The clips on the dashboard: the list, the count, and uploading one.
import type { ClipFiles, ClipRepository } from "./ports";

export function listClipPaths(clips: ClipRepository) {
  return clips.paths();
}

// For the dashboard's log. No clips means no games.
export function countClips(clips: ClipRepository) {
  return clips.count();
}

// Saves the file, then records it, so games can use it right away with no restart.
// The names and bytes are checked first, by the web controller, with the rules in domain/clips.ts.
export async function uploadClip({ clips, files }: { clips: ClipRepository; files: ClipFiles }, language: string, fileName: string, bytes: Uint8Array) {
  const filePath = await files.save(language, fileName, bytes);
  await clips.record(language, filePath);
}
