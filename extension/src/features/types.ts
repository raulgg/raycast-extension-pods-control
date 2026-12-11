export type ListeningModes = "off" | "noise-cancellation" | "transparency" | "adaptive";

export type ConversationAwarenessState = "on" | "off";

export interface StatusSnapshot {
  listeningMode: ListeningModes | null;
  conversationAwareness: ConversationAwarenessState | null;
}

/** A feature's confirmed state with the name of the device that reported it. */
export interface ConfirmedRead<State> {
  state: State;
  deviceName: string | null;
}
