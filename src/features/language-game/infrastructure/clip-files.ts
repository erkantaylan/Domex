// The clips' audio files, on the server's disk in assets/<language>/<file>. The database only
// records where each one is (clip-repository.ts).
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ClipFiles } from "../application/ports";

export const clipFiles: ClipFiles = {
  async save(language, fileName, bytes) {
    const folder = join("assets", language);
    const filePath = join(folder, fileName);
    const partial = `${filePath}.partial`;

    await mkdir(folder, { recursive: true });
    try {
      await Bun.write(partial, bytes);
      // A file only gets its real name once it's complete, so a dropped upload can't leave half a clip.
      await rename(partial, filePath);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    return filePath;
  },
};
