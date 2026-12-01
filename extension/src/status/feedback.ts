import { Toast } from "@raycast/api";
import { ERROR_MESSAGES } from "../cli/errors";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { createCopyErrorAction, getErrorMessage } from "../feedback/error-actions";
import {
  isExpectedStatusRead,
  reportedReadFailures,
  totalReadFailureIncludes,
  type StatusRefreshResult,
} from "./result";

function fulfilledStatusMessage(result: StatusRefreshResult): string {
  const parts: string[] = [];
  if (result.listeningMode.status === "fulfilled") {
    parts.push(`Listening Mode: ${listeningModeSubtitle(result.listeningMode.value)}`);
  }
  if (result.conversationAwareness.status === "fulfilled") {
    parts.push(`Conversation Awareness: ${conversationAwarenessSubtitle(result.conversationAwareness.value)}`);
  }
  return parts.join(" · ");
}

function failureMessage(result: StatusRefreshResult): string {
  const failures = reportedReadFailures(result).map(({ label, reason }) => ({
    label,
    message: getErrorMessage(reason),
  }));

  if (failures.length === 2 && failures[0].message === failures[1].message) {
    return failures[0].message;
  }
  return failures.map(({ label, message }) => `${label}: ${message}`).join(" · ");
}

function subtitleDispatchFailureMessage(result: StatusRefreshResult): string {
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

function applyExpectedToast(toast: Toast, result: StatusRefreshResult): void {
  toast.style = Toast.Style.Success;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;

  if (result.listeningMode.status === "fulfilled" || result.conversationAwareness.status === "fulfilled") {
    toast.title = "Status read";
    toast.message = fulfilledStatusMessage(result);
    return;
  }
  if (totalReadFailureIncludes(result, "no-device")) {
    toast.title = "Not connected";
    toast.message = ERROR_MESSAGES["no-device"];
    return;
  }
  toast.title = "No supported features";
  toast.message = "The connected device supports neither listening mode nor Conversation Awareness.";
}

function applyFailureToast(toast: Toast, result: StatusRefreshResult): void {
  const confirmed = fulfilledStatusMessage(result);
  const readFailure = failureMessage(result);
  const notConnected = totalReadFailureIncludes(result, "no-device") ? ERROR_MESSAGES["no-device"] : "";
  const dispatchFailure = subtitleDispatchFailureMessage(result);
  const message = [confirmed, readFailure, notConnected, dispatchFailure].filter(Boolean).join(" · ");
  const partial = result.listeningMode.status === "fulfilled" || result.conversationAwareness.status === "fulfilled";

  toast.style = Toast.Style.Failure;
  toast.title =
    dispatchFailure && !readFailure
      ? "Could not refresh subtitles"
      : partial
        ? "Status partially read"
        : "Failed to read status";
  toast.message = message;
  toast.primaryAction = createCopyErrorAction(message);
  toast.secondaryAction = undefined;
}

export async function finishToast(toast: Toast, result: StatusRefreshResult): Promise<void> {
  const launchesSucceeded =
    result.subtitleDispatch.listeningMode.status === "fulfilled" &&
    result.subtitleDispatch.conversationAwareness.status === "fulfilled";

  if (isExpectedStatusRead(result) && launchesSucceeded) {
    applyExpectedToast(toast, result);
  } else {
    applyFailureToast(toast, result);
  }

  await toast.show();
}
