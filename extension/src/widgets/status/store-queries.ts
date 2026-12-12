import {
  getLatestReadFinishedAtEpochMilliseconds,
  type ConfirmedStateStore,
  type FeatureRecord,
} from "../../confirmed-state/read";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

export type ConnectionOutcome = "not-connected" | "multiple-devices-connected";

/** Whether the latest read finished less than 10 s ago. False when nothing has been read yet. */
export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}

function isConnectionOutcome(outcome: string | null): outcome is ConnectionOutcome {
  return outcome === "not-connected" || outcome === "multiple-devices-connected";
}

function listFeatureRecords(store: ConfirmedStateStore): FeatureRecord<unknown>[] {
  return [store.listeningMode, store.conversationAwareness].flatMap((record) => (record ? [record] : []));
}

/**
 * Not connected or Multiple devices connected empties the card only when no feature was confirmed by a
 * later read. The newer outcome wins, and Not connected wins over one from the same read.
 */
export function selectConnectionOutcome(store: ConfirmedStateStore): ConnectionOutcome | null {
  const records = listFeatureRecords(store);
  const latestConfirmedReadFinishedAt = Math.max(
    ...records
      .filter((record) => record.latestReadOutcome === null)
      .map((record) => record.latestReadFinishedAtEpochMilliseconds),
  );
  const candidates = records
    .flatMap((record) =>
      isConnectionOutcome(record.latestReadOutcome)
        ? [{ outcome: record.latestReadOutcome, finishedAt: record.latestReadFinishedAtEpochMilliseconds }]
        : [],
    )
    .filter(({ finishedAt }) => finishedAt >= latestConfirmedReadFinishedAt)
    .sort(
      (first, second) =>
        second.finishedAt - first.finishedAt ||
        Number(second.outcome === "not-connected") - Number(first.outcome === "not-connected"),
    );
  return candidates[0]?.outcome ?? null;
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
