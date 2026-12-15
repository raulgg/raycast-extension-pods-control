import * as PodsControlCli from "../cli/client";
import { CliError } from "../cli/errors";
import { type SubtitleRevision } from "../commands/launch-context";
import { type ConfirmedChange } from "../confirmed-state/write";
import { conversationAwarenessHud } from "../features/presentation";
import { ToastManager } from "../feedback/toast-manager";
import { publishConversationAwarenessSubtitle } from "../subtitles/feature-subtitles";
import { extractConfirmedStateReportFromError, runControlOperation, showCliFailure } from "./control-operation";
import type { ConfirmedStateReport, ConversationAwarenessState } from "../features/types";

function createConversationAwarenessChange({
  state,
  deviceName,
}: ConfirmedStateReport<ConversationAwarenessState>): ConfirmedChange {
  return { deviceName, feature: "conversationAwareness", state };
}

async function showToggleFailure(toast: ToastManager, error: unknown): Promise<void> {
  if (error instanceof CliError && error.code === "unsupported") {
    await toast.setToFailure({
      titleOverride: "Conversation Awareness not supported",
      error: new Error("Your connected device doesn't support Conversation Awareness."),
    });
    return;
  }
  await showCliFailure(toast, error);
}

export async function runToggleConversationAwarenessCommand(): Promise<void> {
  const toast = new ToastManager({
    loading: "Toggling Conversation Awareness...",
    success: "Toggled Conversation Awareness",
    failure: "Failed to toggle Conversation Awareness",
  });
  await toast.setToLoading();

  const confirmToggle = async (revision: SubtitleRevision): Promise<ConfirmedChange | null> => {
    try {
      const reportBeforeToggle = await PodsControlCli.getConversationAwareness();
      const nextState: ConversationAwarenessState = reportBeforeToggle.state === "on" ? "off" : "on";
      const confirmedReport = await PodsControlCli.setConversationAwareness(nextState);
      await publishConversationAwarenessSubtitle(confirmedReport.state, revision);
      await toast.setToSuccess({ titleOverride: conversationAwarenessHud(confirmedReport.state) });
      return createConversationAwarenessChange(confirmedReport);
    } catch (error) {
      const carriedReport = extractConfirmedStateReportFromError(
        error,
        PodsControlCli.extractConversationAwarenessReport,
      );
      await publishConversationAwarenessSubtitle(carriedReport?.state ?? null, revision);
      await showToggleFailure(toast, error);
      return carriedReport && createConversationAwarenessChange(carriedReport);
    }
  };

  await runControlOperation("conversation-awareness", toast, confirmToggle);
}
