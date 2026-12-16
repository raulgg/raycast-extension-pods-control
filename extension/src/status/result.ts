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
  settledDeviceStatus: SettledDeviceStatus;
  subtitleDispatch: SubtitleDispatchResult;
}

export interface FeatureReadFailure {
  label: "Listening Mode" | "Conversation Awareness";
  message: string;
}

function hasCliErrorCode(settledDeviceStatus: SettledDeviceStatus, code: CliErrorCode): boolean {
  return (
    settledDeviceStatus.status === "rejected" &&
    settledDeviceStatus.reason instanceof CliError &&
    settledDeviceStatus.reason.code === code
  );
}

export function isNotConnected(settledDeviceStatus: SettledDeviceStatus): boolean {
  return hasCliErrorCode(settledDeviceStatus, "no-device");
}

export function hasConfirmedFeature(settledDeviceStatus: SettledDeviceStatus): boolean {
  const { listeningMode, conversationAwareness } = selectConfirmedStates(settledDeviceStatus);
  return listeningMode !== null || conversationAwareness !== null;
}

export function hasUnavailableFeature(settledDeviceStatus: SettledDeviceStatus): boolean {
  if (settledDeviceStatus.status === "rejected") return hasCliErrorCode(settledDeviceStatus, "unavailable");
  const { listeningMode, conversationAwareness } = settledDeviceStatus.value;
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
function isExpectedWithoutAudioOutput({
  isConfirmedAudioOutput,
  listeningMode,
  conversationAwareness,
}: DeviceStatus): boolean {
  return (
    !isConfirmedAudioOutput && listeningMode.outcome === "confirmed" && conversationAwareness.outcome === "unavailable"
  );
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

export function isNormalStatusRead(settledDeviceStatus: SettledDeviceStatus): boolean {
  if (settledDeviceStatus.status === "rejected") return isNotConnected(settledDeviceStatus);
  return hasConfirmedFeature(settledDeviceStatus) && collectFeatureReadFailures(settledDeviceStatus.value).length === 0;
}
