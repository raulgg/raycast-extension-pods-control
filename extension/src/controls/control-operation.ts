import { launchCommand, LaunchType } from "@raycast/api";
import { getDeviceStatus } from "../cli/client";
import { CliError } from "../cli/errors";
import { type CliPayload } from "../cli/types";
import { type SubtitleRevision } from "../commands/launch-context";
import { PODS_STATUS_COMMAND_NAME } from "../commands/names";
import { recordDeviceStatus } from "../confirmed-state/write";
import { type ToastManager } from "../feedback/toast-manager";
import { type SubtitleChannel, withSubtitleOperation } from "../subtitles/coordination";
import type { DeviceStatus, FeatureReading, SettledDeviceStatus } from "../features/device-status";
import type { ConfirmedStateReport, ConversationAwarenessState, ListeningModes } from "../features/types";

type ConfirmedReading<State> = Extract<FeatureReading<State>, { outcome: "confirmed" }>;

/** The device a change was made on, and only the feature it confirmed. */
export type ConfirmedChange = Pick<DeviceStatus, "deviceName"> &
  (
    | { listeningMode: ConfirmedReading<ListeningModes>; conversationAwareness?: never }
    | { conversationAwareness: ConfirmedReading<ConversationAwarenessState>; listeningMode?: never }
  );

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
      isConfirmedAudioOutput: false,
      listeningMode: { outcome: "read-failed" },
      conversationAwareness: { outcome: "read-failed" },
      ...confirmedChange,
    };
  }
  const deviceStatus = settledDeviceStatus.value;
  // macOS can still report the old state right after a change, so the change wins over the read.
  // Two different names may or may not be the same device, so keep the read as it is.
  const isSameDevice = confirmedChange.deviceName === null || confirmedChange.deviceName === deviceStatus.deviceName;
  return isSameDevice ? { ...deviceStatus, ...confirmedChange, deviceName: deviceStatus.deviceName } : deviceStatus;
}

async function recordDeviceStatusAfterChange(confirmedChange: ConfirmedChange): Promise<void> {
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
  operation: (revision: SubtitleRevision) => Promise<ConfirmedChange | null>,
): Promise<void> {
  let entered = false;
  try {
    await withSubtitleOperation(channel, async (revision) => {
      entered = true;
      const confirmedChange = await operation(revision);
      if (confirmedChange) await recordDeviceStatusAfterChange(confirmedChange);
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
