import { getLatestReadFinishedAtEpochMilliseconds, type ConfirmedStateStore } from "../../confirmed-state/read";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

/** Whether the latest read finished less than 10 s ago. False when nothing has been read yet. */
export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}

/**
 * The device name from the feature record whose latest read finished last, the listening mode's when both
 * finished together, or the other record's when that one has none. A control command writes only its own
 * feature's record, so the two can name different devices until the next status refresh.
 */
export function chooseDeviceName({ listeningMode, conversationAwareness }: ConfirmedStateStore): string | null {
  if (listeningMode === null || conversationAwareness === null) {
    return listeningMode?.deviceName ?? conversationAwareness?.deviceName ?? null;
  }
  const [newerRecord, olderRecord] =
    conversationAwareness.latestReadFinishedAtEpochMilliseconds > listeningMode.latestReadFinishedAtEpochMilliseconds
      ? [conversationAwareness, listeningMode]
      : [listeningMode, conversationAwareness];
  return newerRecord.deviceName ?? olderRecord.deviceName;
}
