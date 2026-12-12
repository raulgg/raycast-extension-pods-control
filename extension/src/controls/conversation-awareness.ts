import * as PodsControlCli from "../cli/client";
import { CliError } from "../cli/errors";
import { deviceNameFromPayload } from "../cli/protocol";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordFeatureReads } from "../confirmed-state/write";
import { conversationAwarenessHud } from "../features/presentation";
import { ToastManager } from "../feedback/toast-manager";
import { publishConversationAwarenessSubtitle } from "../subtitles/feature-subtitles";
import { runWithSubtitleOperation, showCliFailure } from "./control-operation";
import type { ConfirmedRead, ConversationAwarenessState } from "../features/types";

function recordConfirmedConversationAwareness(confirmedRead: ConfirmedRead<ConversationAwarenessState>): void {
  recordFeatureReads({ conversationAwareness: { status: "fulfilled", value: confirmedRead } });
}

function confirmedConversationAwarenessCarriedBy(error: unknown): ConfirmedRead<ConversationAwarenessState> | null {
  if (!(error instanceof CliError)) return null;
  const state = PodsControlCli.confirmedConversationAwareness(error.payload);
  return state ? { state, deviceName: deviceNameFromPayload(error.payload) } : null;
}

export async function runToggleConversationAwarenessCommand(): Promise<void> {
  const toast = new ToastManager({
    loading: "Toggling Conversation Awareness...",
    success: "Toggled Conversation Awareness",
    failure: "Failed to toggle Conversation Awareness",
  });
  await toast.setToLoading();

  const run = async (revision: SubtitleRevision): Promise<void> => {
    try {
      const currentRead = await PodsControlCli.getConversationAwareness();
      const nextState: ConversationAwarenessState = currentRead.state === "on" ? "off" : "on";
      const confirmedRead = await PodsControlCli.setConversationAwareness(nextState);
      recordConfirmedConversationAwareness(confirmedRead);
      await publishConversationAwarenessSubtitle(confirmedRead.state, revision);
      await toast.setToSuccess({ titleOverride: conversationAwarenessHud(confirmedRead.state) });
    } catch (error) {
      const carriedRead = confirmedConversationAwarenessCarriedBy(error);
      if (carriedRead) recordConfirmedConversationAwareness(carriedRead);
      await publishConversationAwarenessSubtitle(carriedRead?.state ?? null, revision);
      if (error instanceof CliError && error.code === "unsupported") {
        await toast.setToFailure({
          titleOverride: "Conversation Awareness not supported",
          error: new Error("Your connected device doesn't support Conversation Awareness."),
        });
        return;
      }
      await showCliFailure(toast, error);
    }
  };

  await runWithSubtitleOperation("conversation-awareness", toast, run);
}
