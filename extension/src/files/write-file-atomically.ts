import { randomUUID } from "crypto";
import { renameSync, unlinkSync, writeFileSync } from "fs";

/** Write UTF-8 contents readable only by the user, so a reader never sees a partly written file. */
export function writeFileAtomically(path: string, contents: string): void {
  // Commands and widgets are worker threads in one process, so process.pid can't name the file.
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryPath, contents, { encoding: "utf8", mode: 0o600 });
    renameSync(temporaryPath, path);
  } catch (error) {
    try {
      unlinkSync(temporaryPath);
    } catch {
      // The temporary file may not have been created before the write failed.
    }
    throw error;
  }
}
