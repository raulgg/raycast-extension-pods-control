import { launchCommand, LaunchType, open, showToast, Toast } from "@raycast/api";
import {
  CLI_SETUP_COMMAND_NAME,
  CYCLE_LISTENING_MODE_COMMAND_NAME,
  PODS_STATUS_COMMAND_NAME,
  TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
} from "../../commands/names";
import { getLatestReadFinishedAtEpochMilliseconds, type ConfirmedStateStore } from "../../confirmed-state/read";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;
const IMMEDIATE_LAUNCH_FAILURE_WAIT_MILLISECONDS = 1_000;
const BLUETOOTH_SETTINGS_URL = "x-apple.systempreferences:com.apple.BluetoothSettings";

export type CommandAction =
  "cycle-listening-mode" | "toggle-conversation-awareness" | "refresh-pods-status" | "manage-cli";

interface CommandLaunch {
  commandName: string;
  commandTitle: string;
  launchType: LaunchType;
}

/** Each action's title is the exact title of the command it launches. */
export const COMMAND_ACTION_LAUNCHES: Record<CommandAction, CommandLaunch> = {
  "cycle-listening-mode": {
    commandName: CYCLE_LISTENING_MODE_COMMAND_NAME,
    commandTitle: "Cycle Listening Mode",
    launchType: LaunchType.UserInitiated,
  },
  "toggle-conversation-awareness": {
    commandName: TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
    commandTitle: "Toggle Conversation Awareness",
    launchType: LaunchType.UserInitiated,
  },
  "refresh-pods-status": {
    commandName: PODS_STATUS_COMMAND_NAME,
    commandTitle: "Refresh Pods Status",
    launchType: LaunchType.Background,
  },
  "manage-cli": {
    commandName: CLI_SETUP_COMMAND_NAME,
    commandTitle: "Manage CLI",
    launchType: LaunchType.UserInitiated,
  },
};

export type StatusRefreshLaunchResult =
  "skipped-after-recent-read" | "finished" | "refresh-pods-status-turned-off" | "failed";

/** Whether the latest read finished less than 10 s ago. False when nothing has been read yet. */
export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}

// Raycast rejects a launch of a turned-off command with "No enabled command: <owner>/<extension>/<command>".
function isCommandTurnedOffError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("No enabled command:");
}

/**
 * Launch Refresh Pods Status in the background for this widget refresh, unless the latest read finished
 * less than 10 s ago. The returned promise settles when the command finishes, so don't hold a render on it.
 */
export async function requestStatusRefreshForWidgetRefresh(
  store: ConfirmedStateStore,
  nowEpochMilliseconds: number,
): Promise<StatusRefreshLaunchResult> {
  if (hasLatestReadFinishedRecently(store, nowEpochMilliseconds)) return "skipped-after-recent-read";
  try {
    await launchCommand({ name: PODS_STATUS_COMMAND_NAME, type: LaunchType.Background });
    return "finished";
  } catch (error) {
    console.error("Failed to launch Refresh Pods Status for a widget refresh", error);
    return isCommandTurnedOffError(error) ? "refresh-pods-status-turned-off" : "failed";
  }
}

type LaunchSettlement = { hasFailed: false } | { hasFailed: true; error: unknown };

const LAUNCH_STILL_RUNNING = Symbol("launch still running");

function waitForImmediateLaunchSettlement(
  launchSettlement: Promise<LaunchSettlement>,
): Promise<LaunchSettlement | typeof LAUNCH_STILL_RUNNING> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const stillRunning = new Promise<typeof LAUNCH_STILL_RUNNING>((resolve) => {
    timeout = setTimeout(() => resolve(LAUNCH_STILL_RUNNING), IMMEDIATE_LAUNCH_FAILURE_WAIT_MILLISECONDS);
  });
  return Promise.race([launchSettlement, stillRunning]).finally(() => clearTimeout(timeout));
}

/**
 * Launch the command behind a card action. `launchCommand` settles only when the launched command
 * finishes, and a control command can wait up to 10 s for the operation lock, so the action waits up
 * to 1 s for an immediate failure, such as a turned-off command, and never for the command to finish.
 */
export async function launchCommandFromAction(action: CommandAction): Promise<void> {
  const { commandName, commandTitle, launchType } = COMMAND_ACTION_LAUNCHES[action];
  const logLaunchFailure = (error: unknown) =>
    console.error(`Failed to launch ${commandTitle} from the Pods Status widget`, error);
  const launchSettlement = launchCommand({ name: commandName, type: launchType }).then(
    (): LaunchSettlement => ({ hasFailed: false }),
    (error: unknown): LaunchSettlement => ({ hasFailed: true, error }),
  );

  const immediateSettlement = await waitForImmediateLaunchSettlement(launchSettlement);
  if (immediateSettlement === LAUNCH_STILL_RUNNING) {
    void launchSettlement.then((lateSettlement) => {
      if (lateSettlement.hasFailed) logLaunchFailure(lateSettlement.error);
    });
    return;
  }
  if (!immediateSettlement.hasFailed) return;
  if (isCommandTurnedOffError(immediateSettlement.error)) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${commandTitle} is turned off`,
      message: "Turn it on in Raycast Settings to use it from the card",
    });
    return;
  }
  logLaunchFailure(immediateSettlement.error);
  await showToast({
    style: Toast.Style.Failure,
    title: `Couldn't launch ${commandTitle}`,
    message:
      immediateSettlement.error instanceof Error
        ? immediateSettlement.error.message
        : String(immediateSettlement.error),
  });
}

export async function openBluetoothSettings(): Promise<void> {
  await open(BLUETOOTH_SETTINGS_URL);
}
