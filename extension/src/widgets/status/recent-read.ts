import { getLatestReadFinishedAtEpochMilliseconds, type ConfirmedStateStore } from "../../confirmed-state/read";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

/** Whether the latest read finished less than 10 s ago. False when nothing has been read yet. */
export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}
