import type { ConversationAwarenessState, ListeningModes, ConfirmedStates } from "./types";

export const FEATURE_READ_OUTCOMES = ["confirmed", "unavailable", "not-supported", "read-failed"] as const;

export type FeatureReadOutcome = (typeof FEATURE_READ_OUTCOMES)[number];

export type FeatureReading<State> =
  { outcome: "confirmed"; state: State } | { outcome: Exclude<FeatureReadOutcome, "confirmed"> };

export interface DeviceReadings {
  deviceName: string | null;
  listeningMode: FeatureReading<ListeningModes>;
  conversationAwareness: FeatureReading<ConversationAwarenessState>;
}

export interface DeviceStatus extends DeviceReadings {
  /** False also when the CLI can't tell whether the device is the audio output. */
  isConfirmedAudioOutput: boolean;
}

export type SettledDeviceStatus = PromiseSettledResult<DeviceStatus>;

function selectConfirmedState<State>(reading: FeatureReading<State>): State | null {
  return reading.outcome === "confirmed" ? reading.state : null;
}

export function selectConfirmedStates(settledDeviceStatus: SettledDeviceStatus): ConfirmedStates {
  if (settledDeviceStatus.status === "rejected") return { listeningMode: null, conversationAwareness: null };
  return {
    listeningMode: selectConfirmedState(settledDeviceStatus.value.listeningMode),
    conversationAwareness: selectConfirmedState(settledDeviceStatus.value.conversationAwareness),
  };
}
