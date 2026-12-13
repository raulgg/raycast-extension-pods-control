import type { ConfirmedStateStore } from "../../confirmed-state/format";
import type { CardAction, DeviceRow } from "./card-model";

const UNKNOWN_DEVICE_TEXT = "Unknown device";
export const DEVICE_ICON_TOOLTIP = "Device";

export function createDeviceRow(
  chosenDeviceName: string | null,
  refreshPodsStatusOrSettingsAction: CardAction,
): DeviceRow {
  return {
    text: chosenDeviceName ?? UNKNOWN_DEVICE_TEXT,
    iconTooltip: DEVICE_ICON_TOOLTIP,
    actions: ["open-bluetooth-settings", refreshPodsStatusOrSettingsAction],
  };
}

// The two parallel reads of one status refresh may name different devices.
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
