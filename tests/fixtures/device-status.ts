import type { DeviceStatus } from "@/features/device-status";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";

export function createConfirmedDeviceStatus(
  listeningMode: ListeningModes,
  conversationAwareness: ConversationAwarenessState,
  deviceName = "AirPods Pro",
): DeviceStatus {
  return {
    deviceName,
    isConfirmedAudioOutput: true,
    listeningMode: { outcome: "confirmed", state: listeningMode },
    conversationAwareness: { outcome: "confirmed", state: conversationAwareness },
  };
}
