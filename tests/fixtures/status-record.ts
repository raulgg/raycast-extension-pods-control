import { calculateEpochMillisecondsSecondsAgo } from "./fixed-clock";
import type { FeatureRecord, StatusRecord } from "@/confirmed-state/format";
import type { FeatureReading } from "@/features/device-status";

const LATEST_READ_FINISHED_SECONDS_AGO = 30;

export function createConfirmedFeature<State>(
  state: State,
  confirmedSecondsAgo = LATEST_READ_FINISHED_SECONDS_AGO,
): FeatureRecord<State> {
  return {
    lastConfirmed: {
      state,
      confirmedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(confirmedSecondsAgo),
    },
    latestReadOutcome: "confirmed",
  };
}

export function createUnconfirmedFeature<State>(
  latestReadOutcome: Exclude<FeatureReading<State>["outcome"], "confirmed">,
  lastConfirmedState: State | null = null,
  confirmedSecondsAgo = LATEST_READ_FINISHED_SECONDS_AGO + 300,
): FeatureRecord<State> {
  return {
    lastConfirmed:
      lastConfirmedState === null
        ? null
        : createConfirmedFeature(lastConfirmedState, confirmedSecondsAgo).lastConfirmed,
    latestReadOutcome,
  };
}

export function createStatusRecord({
  readFinishedSecondsAgo = LATEST_READ_FINISHED_SECONDS_AGO,
  ...overrides
}: Partial<StatusRecord> & { readFinishedSecondsAgo?: number } = {}): StatusRecord {
  return {
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    latestReadFinishedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(readFinishedSecondsAgo),
    listeningMode: createConfirmedFeature("transparency", readFinishedSecondsAgo),
    conversationAwareness: createConfirmedFeature("on", readFinishedSecondsAgo),
    ...overrides,
  };
}
