import { calculateEpochMillisecondsSecondsAgo } from "./fixed-clock";
import type { ConfirmedStateStore, FeatureRecord, ReadOutcome } from "@/confirmed-state/format";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";

export function createConfirmedRecord<State>(
  state: State,
  readFinishedSecondsAgo: number,
  deviceName: string | null = "AirPods Pro",
): FeatureRecord<State> {
  return {
    lastConfirmed: {
      state,
      confirmedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(readFinishedSecondsAgo),
    },
    latestReadOutcome: null,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(readFinishedSecondsAgo),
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
        : {
            state: lastConfirmedState,
            confirmedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(readFinishedSecondsAgo + 300),
          },
    latestReadOutcome: outcome,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(readFinishedSecondsAgo),
  };
}

export function createConfirmedStateStore(
  listeningMode: FeatureRecord<ListeningModes> | null,
  conversationAwareness: FeatureRecord<ConversationAwarenessState> | null,
): ConfirmedStateStore {
  return { listeningMode, conversationAwareness };
}
