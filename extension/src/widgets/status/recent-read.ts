import type { ConfirmedStateStore } from "../../confirmed-state/format";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

/** When the newer of the two features' latest reads finished, or null when nothing has been read yet. */
export function getLatestReadFinishedAtEpochMilliseconds(store: ConfirmedStateStore): number | null {
  const readTimes = [store.listeningMode, store.conversationAwareness].flatMap((record) =>
    record ? [record.latestReadFinishedAtEpochMilliseconds] : [],
  );
  return readTimes.length > 0 ? Math.max(...readTimes) : null;
}

/** Whether the latest read finished less than 10 s ago. False when nothing has been read yet. */
export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}
