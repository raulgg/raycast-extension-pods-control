import { launchCommand, LaunchType, open, showToast, Toast } from "@raycast/api";
import {
  CLI_SETUP_COMMAND_NAME,
  CYCLE_LISTENING_MODE_COMMAND_NAME,
  PODS_STATUS_COMMAND_NAME,
  TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
} from "../../commands/names";
import { isCommandTurnedOffError } from "./command-turned-off-error";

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

type SettledLaunch = { hasFailed: false } | { hasFailed: true; error: unknown };

const LAUNCH_STILL_RUNNING = Symbol("launch still running");

function waitForImmediatelySettledLaunch(
  settledLaunch: Promise<SettledLaunch>,
): Promise<SettledLaunch | typeof LAUNCH_STILL_RUNNING> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const stillRunning = new Promise<typeof LAUNCH_STILL_RUNNING>((resolve) => {
    timeout = setTimeout(() => resolve(LAUNCH_STILL_RUNNING), IMMEDIATE_LAUNCH_FAILURE_WAIT_MILLISECONDS);
  });
  return Promise.race([settledLaunch, stillRunning]).finally(() => clearTimeout(timeout));
}

function logLaunchFailure(commandTitle: string, error: unknown): void {
  console.error(`Failed to launch ${commandTitle} from the Pods Status widget`, error);
}

async function reportImmediateLaunchFailure(commandTitle: string, error: unknown): Promise<void> {
  if (isCommandTurnedOffError(error)) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${commandTitle} is turned off`,
      message: "Turn it on in Raycast Settings to use it from the card",
    });
    return;
  }
  logLaunchFailure(commandTitle, error);
  await showToast({
    style: Toast.Style.Failure,
    title: `Couldn't launch ${commandTitle}`,
    message: error instanceof Error ? error.message : String(error),
  });
}

/**
 * Launch the command behind a card action. `launchCommand` settles only when the launched command
 * finishes, and a control command can wait up to 10 s for the operation lock, so the action waits up
 * to 1 s for an immediate failure, such as a turned-off command, and never for the command to finish.
 */
export async function launchCommandFromAction(action: CommandAction): Promise<void> {
  const { commandName, commandTitle, launchType } = COMMAND_ACTION_LAUNCHES[action];
  const settledLaunch = launchCommand({ name: commandName, type: launchType }).then(
    (): SettledLaunch => ({ hasFailed: false }),
    (error: unknown): SettledLaunch => ({ hasFailed: true, error }),
  );

  const immediatelySettledLaunch = await waitForImmediatelySettledLaunch(settledLaunch);
  if (immediatelySettledLaunch === LAUNCH_STILL_RUNNING) {
    void settledLaunch.then((lateSettledLaunch) => {
      if (lateSettledLaunch.hasFailed) logLaunchFailure(commandTitle, lateSettledLaunch.error);
    });
    return;
  }
  if (immediatelySettledLaunch.hasFailed)
    await reportImmediateLaunchFailure(commandTitle, immediatelySettledLaunch.error);
}

export async function openBluetoothSettings(): Promise<void> {
  await open(BLUETOOTH_SETTINGS_URL);
}
