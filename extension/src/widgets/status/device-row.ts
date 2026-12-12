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
