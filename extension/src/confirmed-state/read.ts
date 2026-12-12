import { readFileSync } from "fs";
import { confirmedStateFilePath, parseConfirmedStateStore, type ConfirmedStateStore } from "./format";

function createNothingReadStore(): ConfirmedStateStore {
  return { listeningMode: null, conversationAwareness: null };
}

/**
 * Read the last confirmed state of each feature. A missing, malformed, or unknown-format file
 * reads as nothing read yet, so this never throws.
 */
export function readConfirmedStateStore(): ConfirmedStateStore {
  try {
    return parseConfirmedStateStore(readFileSync(confirmedStateFilePath(), "utf8")) ?? createNothingReadStore();
  } catch {
    return createNothingReadStore();
  }
}

/** When the newer of the two features' latest reads finished, or null when nothing has been read yet. */
export function getLatestReadFinishedAtEpochMilliseconds(store: ConfirmedStateStore): number | null {
  const readTimes = [store.listeningMode, store.conversationAwareness].flatMap((record) =>
    record ? [record.latestReadFinishedAtEpochMilliseconds] : [],
  );
  return readTimes.length > 0 ? Math.max(...readTimes) : null;
}
