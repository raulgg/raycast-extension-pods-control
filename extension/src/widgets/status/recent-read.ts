import type { StatusRecord } from "../../confirmed-state/format";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

export function hasLatestReadFinishedRecently(
  { latestReadFinishedAtEpochMilliseconds }: StatusRecord,
  nowEpochMilliseconds: number,
): boolean {
  return nowEpochMilliseconds - latestReadFinishedAtEpochMilliseconds < RECENT_READ_WINDOW_MILLISECONDS;
}
