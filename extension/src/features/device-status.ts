import type { ConversationAwarenessState, ListeningModes, StatusSnapshot } from "./types";

export type FeatureReading<State> =
  { outcome: "confirmed"; state: State } | { outcome: "unavailable" | "not-supported" | "read-failed" };

export interface DeviceStatus {
  deviceName: string | null;
  listeningMode: FeatureReading<ListeningModes>;
  conversationAwareness: FeatureReading<ConversationAwarenessState>;
}

export type SettledDeviceStatus = PromiseSettledResult<DeviceStatus>;

function selectConfirmedState<State>(reading: FeatureReading<State>): State | null {
  return reading.outcome === "confirmed" ? reading.state : null;
}

export function selectConfirmedStates(settledDeviceStatus: SettledDeviceStatus): StatusSnapshot {
  if (settledDeviceStatus.status === "rejected") return { listeningMode: null, conversationAwareness: null };
  return {
    listeningMode: selectConfirmedState(settledDeviceStatus.value.listeningMode),
    conversationAwareness: selectConfirmedState(settledDeviceStatus.value.conversationAwareness),
  };
}
