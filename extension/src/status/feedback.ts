import { Toast } from "@raycast/api";
import { ERROR_MESSAGES } from "../cli/errors";
import { selectConfirmedStates, type SettledDeviceStatus } from "../features/device-status";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { createCopyErrorAction, getErrorMessage } from "../feedback/error-actions";
import {
  collectFeatureReadFailures,
  hasConfirmedFeature,
  isNormalStatusRead,
  isNotConnected,
  type StatusRefreshResult,
} from "./result";

function formatConfirmedStatusMessage(deviceStatus: SettledDeviceStatus): string {
  const { listeningMode, conversationAwareness } = selectConfirmedStates(deviceStatus);
  const parts: string[] = [];
  if (listeningMode) parts.push(`Listening Mode: ${listeningModeSubtitle(listeningMode)}`);
  if (conversationAwareness) {
    parts.push(`Conversation Awareness: ${conversationAwarenessSubtitle(conversationAwareness)}`);
  }
  return parts.join(" · ");
}

function formatReadFailureMessage(deviceStatus: SettledDeviceStatus): string {
  if (isNotConnected(deviceStatus)) return "";
  if (deviceStatus.status === "rejected") return getErrorMessage(deviceStatus.reason);

  const failures = collectFeatureReadFailures(deviceStatus.value);
  if (failures.length === 2 && failures[0].message === failures[1].message) {
    return failures[0].message;
  }
  return failures.map(({ label, message }) => `${label}: ${message}`).join(" · ");
}

function formatSubtitleDispatchFailureMessage(result: StatusRefreshResult): string {
  const failures: Array<{ label: string; message: string }> = [];
  if (result.subtitleDispatch.listeningMode.status === "rejected") {
    failures.push({
      label: "Listening Mode subtitle",
      message: getErrorMessage(result.subtitleDispatch.listeningMode.reason),
    });
  }
  if (result.subtitleDispatch.conversationAwareness.status === "rejected") {
    failures.push({
      label: "Conversation Awareness subtitle",
      message: getErrorMessage(result.subtitleDispatch.conversationAwareness.reason),
    });
  }
  return failures.map(({ label, message }) => `${label}: ${message}`).join(" · ");
}

function applyNormalStatusToast(toast: Toast, result: StatusRefreshResult): void {
  toast.style = Toast.Style.Success;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;

  if (hasConfirmedFeature(result.deviceStatus)) {
    toast.title = "Status read";
    toast.message = formatConfirmedStatusMessage(result.deviceStatus);
    return;
  }
  if (isNotConnected(result.deviceStatus)) {
    toast.title = "Not connected";
    toast.message = ERROR_MESSAGES["no-device"];
  }
}

function chooseFailureToastTitle(result: StatusRefreshResult, readFailure: string, dispatchFailure: string): string {
  if (dispatchFailure && !readFailure) return "Could not refresh subtitles";
  if (hasConfirmedFeature(result.deviceStatus)) return "Status partially read";
  return "Failed to read status";
}

function applyFailureToast(toast: Toast, result: StatusRefreshResult): void {
  const readFailure = formatReadFailureMessage(result.deviceStatus);
  const dispatchFailure = formatSubtitleDispatchFailureMessage(result);
  const notConnected = isNotConnected(result.deviceStatus) ? ERROR_MESSAGES["no-device"] : "";
  const message = [formatConfirmedStatusMessage(result.deviceStatus), readFailure, notConnected, dispatchFailure]
    .filter(Boolean)
    .join(" · ");

  toast.style = Toast.Style.Failure;
  toast.title = chooseFailureToastTitle(result, readFailure, dispatchFailure);
  toast.message = message;
  toast.primaryAction = createCopyErrorAction(message);
  toast.secondaryAction = undefined;
}

function hasSuccessfulSubtitleLaunches(result: StatusRefreshResult): boolean {
  return (
    result.subtitleDispatch.listeningMode.status === "fulfilled" &&
    result.subtitleDispatch.conversationAwareness.status === "fulfilled"
  );
}

export async function finishToast(toast: Toast, result: StatusRefreshResult): Promise<void> {
  if (isNormalStatusRead(result.deviceStatus) && hasSuccessfulSubtitleLaunches(result)) {
    applyNormalStatusToast(toast, result);
  } else {
    applyFailureToast(toast, result);
  }

  await toast.show();
}
