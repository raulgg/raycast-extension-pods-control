import { launchCommand, LaunchType } from "@raycast/api";
import { getDeviceStatus } from "../cli/client";
import { CliError } from "../cli/errors";
import { type CliResourceOrInterruptedPayload } from "../cli/types";
import { type SubtitleRevision } from "../commands/launch-context";
import { PODS_STATUS_COMMAND_NAME } from "../commands/names";
import { saveDeviceStatusRead, type ConfirmedChange } from "../confirmed-state/write";
import { type ToastManager } from "../feedback/toast-manager";
import { type SubtitleChannel, withSubtitleOperation } from "../subtitles/coordination";
import type { ConfirmedStateReport } from "../features/types";

export function extractConfirmedStateReportFromError<State>(
  error: unknown,
  buildReport: (payload: CliResourceOrInterruptedPayload | null) => ConfirmedStateReport<State> | null,
): ConfirmedStateReport<State> | null {
  return error instanceof CliError ? buildReport(error.payload) : null;
}

const OFF_NOT_SET_HINT =
  "macOS did not confirm Off after the requested change. Off Listening Mode may be turned off in your AirPods or Beats settings; " +
  "turn it on, or disable Off in the Cycle Listening Mode preferences and disable the Set to Off command.";

async function requestBackgroundStatusRefresh(): Promise<void> {
  try {
    await launchCommand({ name: PODS_STATUS_COMMAND_NAME, type: LaunchType.Background });
  } catch (error) {
    console.error("Failed to launch Refresh Pods Status after control action", error);
  }
}

export async function runControlOperation(
  channel: SubtitleChannel,
  toast: ToastManager,
  operation: (revision: SubtitleRevision) => Promise<ConfirmedChange | null>,
): Promise<void> {
  let hasEnteredOperation = false;
  try {
    await withSubtitleOperation(channel, async (revision) => {
      hasEnteredOperation = true;
      const confirmedChange = await operation(revision);
      if (confirmedChange) await saveDeviceStatusRead(getDeviceStatus(), confirmedChange);
    });
  } catch (error) {
    if (hasEnteredOperation) throw error;

    await toast.setToFailure({ error });
  } finally {
    // A status refresh acquires the same lock, so launch it only after release.
    if (hasEnteredOperation) await requestBackgroundStatusRefresh();
  }
}

export async function showCliFailure(
  toast: ToastManager,
  error: unknown,
  options: { isOffRequested?: boolean } = {},
): Promise<void> {
  if (error instanceof CliError) {
    if (error.code === "no-device") {
      await toast.setToFailure({ titleOverride: "Not connected", error, copyText: error.details });
      return;
    }
    if (error.code === "no-op" && options.isOffRequested) {
      await toast.setToFailure({ titleOverride: "Off was not set", error: new Error(OFF_NOT_SET_HINT) });
      return;
    }
  }
  await toast.setToFailure({ error, copyText: error instanceof CliError ? error.details : undefined });
}
