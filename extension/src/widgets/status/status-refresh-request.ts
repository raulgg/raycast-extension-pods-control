import { launchCommand, LaunchType } from "@raycast/api";
import { PODS_STATUS_COMMAND_NAME } from "../../commands/names";
import { isCommandTurnedOffError } from "./command-turned-off-error";
import { hasLatestReadFinishedRecently } from "./recent-read";
import type { ConfirmedStateStore } from "../../confirmed-state/format";

export type StatusRefreshRequestOutcome =
  "skipped-after-recent-read" | "finished" | "refresh-pods-status-turned-off" | "failed";

/**
 * Launch Refresh Pods Status in the background for this widget refresh, unless the latest read finished
 * less than 10 s ago. The returned promise settles when the command finishes, so don't hold a render on it.
 */
export async function requestStatusRefreshForWidgetRefresh(
  store: ConfirmedStateStore,
  nowEpochMilliseconds: number,
): Promise<StatusRefreshRequestOutcome> {
  if (hasLatestReadFinishedRecently(store, nowEpochMilliseconds)) return "skipped-after-recent-read";
  try {
    await launchCommand({ name: PODS_STATUS_COMMAND_NAME, type: LaunchType.Background });
    return "finished";
  } catch (error) {
    console.error("Failed to launch Refresh Pods Status for a widget refresh", error);
    return isCommandTurnedOffError(error) ? "refresh-pods-status-turned-off" : "failed";
  }
}
