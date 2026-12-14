import { launchCommand, LaunchType } from "@raycast/api";
import { getDeviceStatus } from "../cli/client";
import { CliError } from "../cli/errors";
import { type CliPayload } from "../cli/types";
import { type SubtitleRevision } from "../commands/launch-context";
import { PODS_STATUS_COMMAND_NAME } from "../commands/names";
import { recordDeviceStatus } from "../confirmed-state/write";
import { type ToastManager } from "../feedback/toast-manager";
import { type SubtitleChannel, withSubtitleOperation } from "../subtitles/coordination";
import type { DeviceStatus, SettledDeviceStatus } from "../features/device-status";
import type { ConfirmedStateReport } from "../features/types";

/** The device a change was made on, and only the feature it confirmed. */
type ConfirmedChange = Pick<DeviceStatus, "deviceName"> & Partial<DeviceStatus>;

export function extractConfirmedStateReportFromError<State>(
  error: unknown,
  buildReport: (payload: CliPayload | null) => ConfirmedStateReport<State> | null,
): ConfirmedStateReport<State> | null {
  return error instanceof CliError ? buildReport(error.payload) : null;
}

function createDeviceStatusAfterChange(
  confirmedChange: ConfirmedChange,
  settledDeviceStatus: SettledDeviceStatus,
): DeviceStatus {
  if (settledDeviceStatus.status === "rejected") {
    return {
      listeningMode: { outcome: "read-failed" },
      conversationAwareness: { outcome: "read-failed" },
      ...confirmedChange,
    };
  }
  const deviceStatus = settledDeviceStatus.value;
  // macOS can report the old state right after a change, and the CLI can name one device in two ways.
  return deviceStatus.deviceName === confirmedChange.deviceName
    ? { ...deviceStatus, ...confirmedChange }
    : deviceStatus;
}

export async function recordDeviceStatusAfterChange(confirmedChange: ConfirmedChange): Promise<void> {
  const [settledDeviceStatus] = await Promise.allSettled([getDeviceStatus()]);
  recordDeviceStatus({
    status: "fulfilled",
    value: createDeviceStatusAfterChange(confirmedChange, settledDeviceStatus),
  });
}

const OFF_NOT_SET_HINT =
  "macOS did not confirm Off after the requested change. Off Listening Mode may be turned off in your AirPods or Beats settings; " +
  "turn it on, or disable Off in the Cycle Listening Mode preferences and disable the Set to Off command.";

export async function runWithSubtitleOperation(
  channel: SubtitleChannel,
  toast: ToastManager,
  operation: (revision: SubtitleRevision) => Promise<void>,
): Promise<void> {
  let entered = false;
  try {
    await withSubtitleOperation(channel, async (revision) => {
      entered = true;
      await operation(revision);
    });
  } catch (error) {
    if (entered) throw error;

    await toast.setToFailure({ error });
  } finally {
    // A status refresh acquires the same lock, so launch it only after release.
    if (entered) {
      try {
        await launchCommand({ name: PODS_STATUS_COMMAND_NAME, type: LaunchType.Background });
      } catch (error) {
        console.error("Failed to launch Refresh Pods Status after control action", error);
      }
    }
  }
}

export async function showCliFailure(
  toast: ToastManager,
  error: unknown,
  options: { offRequested?: boolean } = {},
): Promise<void> {
  if (error instanceof CliError) {
    if (error.code === "no-device") {
      await toast.setToFailure({ titleOverride: "Not connected", error, copyText: error.details });
      return;
    }
    if (error.code === "no-op" && options.offRequested) {
      await toast.setToFailure({ titleOverride: "Off was not set", error: new Error(OFF_NOT_SET_HINT) });
      return;
    }
  }
  await toast.setToFailure({ error, copyText: error instanceof CliError ? error.details : undefined });
}
