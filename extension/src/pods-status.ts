import { LaunchType, type LaunchProps } from "@raycast/api";
import { runWithCliGuard } from "./setup/guard";
import { resetStatusSubtitles, runStatusRefresh } from "./status/refresh";

export default async function main({ launchType }: LaunchProps) {
  if (launchType === LaunchType.Background) {
    await runStatusRefresh({ shouldShowFeedback: false });
    return;
  }

  await runWithCliGuard(() => runStatusRefresh({ shouldShowFeedback: true }), {
    onUnavailable: resetStatusSubtitles,
  });
}
