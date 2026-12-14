import { CliError, ERROR_MESSAGES, type CliErrorCode } from "../cli/errors";
import {
  selectConfirmedStates,
  type DeviceStatus,
  type FeatureReading,
  type SettledDeviceStatus,
} from "../features/device-status";

export interface SubtitleDispatchResult {
  listeningMode: PromiseSettledResult<void>;
  conversationAwareness: PromiseSettledResult<void>;
}

export interface StatusRefreshResult {
  deviceStatus: SettledDeviceStatus;
  subtitleDispatch: SubtitleDispatchResult;
}

export interface FeatureReadFailure {
  label: "Listening Mode" | "Conversation Awareness";
  message: string;
}

function hasCliErrorCode(deviceStatus: SettledDeviceStatus, code: CliErrorCode): boolean {
  return (
    deviceStatus.status === "rejected" && deviceStatus.reason instanceof CliError && deviceStatus.reason.code === code
  );
}

export function isNotConnected(deviceStatus: SettledDeviceStatus): boolean {
  return hasCliErrorCode(deviceStatus, "no-device");
}

export function hasConfirmedFeature(deviceStatus: SettledDeviceStatus): boolean {
  const { listeningMode, conversationAwareness } = selectConfirmedStates(deviceStatus);
  return listeningMode !== null || conversationAwareness !== null;
}

export function hasUnavailableFeature(deviceStatus: SettledDeviceStatus): boolean {
  if (deviceStatus.status === "rejected") return hasCliErrorCode(deviceStatus, "unavailable");
  const { listeningMode, conversationAwareness } = deviceStatus.value;
  return listeningMode.outcome === "unavailable" || conversationAwareness.outcome === "unavailable";
}

function describeReadFailure(reading: FeatureReading<unknown>): string | null {
  switch (reading.outcome) {
    case "unavailable":
      return ERROR_MESSAGES.unavailable;
    case "read-failed":
      return ERROR_MESSAGES["read-error"];
    default:
      return null;
  }
}

// macOS exposes Conversation Awareness only while the device is the audio output.
function isExpectedWithoutAudioOutput({ listeningMode, conversationAwareness }: DeviceStatus): boolean {
  return listeningMode.outcome === "confirmed" && conversationAwareness.outcome === "unavailable";
}

export function collectFeatureReadFailures(deviceStatus: DeviceStatus): FeatureReadFailure[] {
  if (isExpectedWithoutAudioOutput(deviceStatus)) return [];

  const listeningModeMessage = describeReadFailure(deviceStatus.listeningMode);
  const conversationAwarenessMessage = describeReadFailure(deviceStatus.conversationAwareness);
  const failures: FeatureReadFailure[] = [];
  if (listeningModeMessage) failures.push({ label: "Listening Mode", message: listeningModeMessage });
  if (conversationAwarenessMessage) {
    failures.push({ label: "Conversation Awareness", message: conversationAwarenessMessage });
  }
  return failures;
}

export function isNormalStatusRead(deviceStatus: SettledDeviceStatus): boolean {
  if (deviceStatus.status === "rejected") return isNotConnected(deviceStatus);
  return hasConfirmedFeature(deviceStatus) && collectFeatureReadFailures(deviceStatus.value).length === 0;
}
