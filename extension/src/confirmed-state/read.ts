import { readFileSync } from "fs";
import { confirmedStateFilePath, parseConfirmedStateStore, type ConfirmedStateStore } from "./format";

function createUnreadStore(): ConfirmedStateStore {
  return { listeningMode: null, conversationAwareness: null };
}

/**
 * Read the last confirmed state of each feature. A missing, malformed, or unknown-format file
 * reads as nothing read yet, so this never throws.
 */
export function readConfirmedStateStore(): ConfirmedStateStore {
  try {
    return parseConfirmedStateStore(readFileSync(confirmedStateFilePath(), "utf8")) ?? createUnreadStore();
  } catch {
    return createUnreadStore();
  }
}
