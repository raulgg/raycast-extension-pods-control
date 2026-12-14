import * as PodsControlCli from "../cli/client";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordDeviceStatus } from "../confirmed-state/write";
import { selectConfirmedStates } from "../features/device-status";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleOperation } from "../subtitles/coordination";
import type { ConversationAwarenessState, ListeningModes, ConfirmedStates } from "../features/types";

async function readAndRecordConfirmedStates(): Promise<ConfirmedStates> {
  const [settledDeviceStatus] = await Promise.allSettled([PodsControlCli.getDeviceStatus()]);
  recordDeviceStatus(settledDeviceStatus);
  return selectConfirmedStates(settledDeviceStatus);
}

export async function publishListeningModeSubtitle(
  mode: ListeningModes | null,
  revision?: SubtitleRevision,
): Promise<void> {
  if (mode) {
    await publishCommandSubtitle(listeningModeSubtitle(mode), { channel: "listening-mode", revision });
  } else {
    await resetCommandSubtitle({ channel: "listening-mode", revision });
  }
}

export async function publishConversationAwarenessSubtitle(
  state: ConversationAwarenessState | null,
  revision?: SubtitleRevision,
): Promise<void> {
  if (state) {
    await publishCommandSubtitle(conversationAwarenessSubtitle(state), { channel: "conversation-awareness", revision });
  } else {
    await resetCommandSubtitle({ channel: "conversation-awareness", revision });
  }
}

export async function refreshListeningModeSubtitle(): Promise<void> {
  try {
    await withSubtitleOperation("listening-mode", async (revision) => {
      const { listeningMode } = await readAndRecordConfirmedStates();
      await publishListeningModeSubtitle(listeningMode, revision);
    });
  } catch (error) {
    console.error("Failed to coordinate listening-mode refresh", error);
  }
}

export async function refreshConversationAwarenessSubtitle(): Promise<void> {
  try {
    await withSubtitleOperation("conversation-awareness", async (revision) => {
      const { conversationAwareness } = await readAndRecordConfirmedStates();
      await publishConversationAwarenessSubtitle(conversationAwareness, revision);
    });
  } catch (error) {
    console.error("Failed to coordinate Conversation Awareness refresh", error);
  }
}
