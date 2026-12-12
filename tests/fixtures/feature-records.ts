import type { ConfirmedStateStore, FeatureRecord, ReadOutcome } from "@/confirmed-state/read";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";

// 2025-12-11 14:32:00 UTC
export const NOW_EPOCH_MILLISECONDS = 1_765_463_520_000;

export function secondsAgo(seconds: number): number {
  return NOW_EPOCH_MILLISECONDS - seconds * 1000;
}

export function createConfirmedRecord<State>(
  state: State,
  readFinishedSecondsAgo: number,
  deviceName: string | null = "AirPods Pro",
): FeatureRecord<State> {
  return {
    lastConfirmed: { state, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo) },
    latestReadOutcome: null,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo),
  };
}

export function createUnconfirmedRecord<State>(
  outcome: ReadOutcome,
  readFinishedSecondsAgo: number,
  lastConfirmedState: State | null = null,
  deviceName: string | null = "AirPods Pro",
): FeatureRecord<State> {
  return {
    lastConfirmed:
      lastConfirmedState === null
        ? null
        : { state: lastConfirmedState, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo + 300) },
    latestReadOutcome: outcome,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo),
  };
}

export function createStore(
  listeningMode: FeatureRecord<ListeningModes> | null,
  conversationAwareness: FeatureRecord<ConversationAwarenessState> | null,
): ConfirmedStateStore {
  return { listeningMode, conversationAwareness };
}
