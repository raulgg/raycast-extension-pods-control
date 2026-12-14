import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import * as PodsControlCli from "../cli/client";
import { type SubtitleRevision } from "../commands/launch-context";
import { CYCLE_LISTENING_MODE_COMMAND_NAME, TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME } from "../commands/names";
import { recordDeviceStatus } from "../confirmed-state/write";
import { selectConfirmedStates, type SettledDeviceStatus } from "../features/device-status";
import { formatStatusSubtitle } from "../features/presentation";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleSnapshotOperation } from "../subtitles/coordination";
import { finishToast } from "./feedback";
import { hasUnavailableFeature, isNotConnected, type StatusRefreshResult } from "./result";
import type {
  ConversationAwarenessSubtitleRefreshContext,
  ListeningModeSubtitleRefreshContext,
} from "../commands/launch-context";
import type { ConversationAwarenessState, ListeningModes } from "../features/types";
import type { SubtitleDispatchResult } from "./result";

// Each feature command publishes its own subtitle.
async function dispatchSubtitleRefreshes(
  mode: ListeningModes | null,
  state: ConversationAwarenessState | null,
  listeningRevision?: SubtitleRevision,
  conversationRevision?: SubtitleRevision,
): Promise<SubtitleDispatchResult> {
  const listeningContext: ListeningModeSubtitleRefreshContext = {
    operation: "refresh-listening-mode-subtitle",
    mode,
    ...(listeningRevision ? { revision: listeningRevision } : {}),
  };
  const conversationContext: ConversationAwarenessSubtitleRefreshContext = {
    operation: "refresh-conversation-awareness-subtitle",
    state,
    ...(conversationRevision ? { revision: conversationRevision } : {}),
  };
  const [listeningMode, conversationAwareness] = await Promise.allSettled([
    launchCommand({
      name: CYCLE_LISTENING_MODE_COMMAND_NAME,
      type: LaunchType.Background,
      context: listeningContext,
    }),
    launchCommand({
      name: TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
      type: LaunchType.Background,
      context: conversationContext,
    }),
  ]);

  return { listeningMode, conversationAwareness };
}

function logSubtitleDispatchFailures(result: SubtitleDispatchResult): void {
  if (result.listeningMode.status === "rejected") {
    console.error("Failed to dispatch Cycle Listening Mode subtitle refresh", result.listeningMode.reason);
  }
  if (result.conversationAwareness.status === "rejected") {
    console.error(
      "Failed to dispatch Toggle Conversation Awareness subtitle refresh",
      result.conversationAwareness.reason,
    );
  }
}

export async function resetStatusSubtitles(): Promise<void> {
  try {
    await withSubtitleSnapshotOperation(async (revision) => {
      await resetCommandSubtitle({ channel: "status", revision });
      logSubtitleDispatchFailures(await dispatchSubtitleRefreshes(null, null, revision, revision));
    });
  } catch (error) {
    console.error("Failed to coordinate status subtitle reset", error);
  }
}

async function publishStatusSubtitle(
  settledDeviceStatus: SettledDeviceStatus,
  revision: SubtitleRevision,
): Promise<void> {
  const subtitle = formatStatusSubtitle(selectConfirmedStates(settledDeviceStatus));
  if (subtitle) {
    await publishCommandSubtitle(subtitle, { channel: "status", revision });
  } else if (isNotConnected(settledDeviceStatus)) {
    await publishCommandSubtitle("Not connected", { channel: "status", revision });
  } else if (hasUnavailableFeature(settledDeviceStatus)) {
    await resetCommandSubtitle({ channel: "status", revision });
  }
  // A transient failure is not evidence that the last confirmed state changed.
}

export async function refreshStatus(): Promise<StatusRefreshResult> {
  try {
    return await withSubtitleSnapshotOperation(async (revision) => {
      const [settledDeviceStatus] = await Promise.allSettled([PodsControlCli.getDeviceStatus()]);
      recordDeviceStatus(settledDeviceStatus);

      await publishStatusSubtitle(settledDeviceStatus, revision);

      const { listeningMode, conversationAwareness } = selectConfirmedStates(settledDeviceStatus);
      const subtitleDispatch = await dispatchSubtitleRefreshes(
        listeningMode,
        conversationAwareness,
        revision,
        revision,
      );
      return { settledDeviceStatus, subtitleDispatch };
    });
  } catch (reason) {
    // Omit the revision so the feature commands read again instead of clearing their subtitles.
    const subtitleDispatch = await dispatchSubtitleRefreshes(null, null);
    return { settledDeviceStatus: { status: "rejected", reason }, subtitleDispatch };
  }
}

export async function runStatusRefresh({ showFeedback }: { showFeedback: boolean }): Promise<void> {
  const toast = showFeedback
    ? await showToast({
        style: Toast.Style.Animated,
        title: "Reading status...",
      })
    : null;
  const result = await refreshStatus();

  if (toast) {
    await finishToast(toast, result);
  } else {
    logSubtitleDispatchFailures(result.subtitleDispatch);
  }
}
