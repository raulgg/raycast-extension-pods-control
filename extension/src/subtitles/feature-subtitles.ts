import * as PodsControlCli from "../cli/client";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordFeatureReads, type FeatureRead } from "../confirmed-state/write";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleOperation } from "../subtitles/coordination";
import type { ConfirmedRead, ConversationAwarenessState, ListeningModes } from "../features/types";

async function readFeature<State>(
  readConfirmedState: () => Promise<ConfirmedRead<State>>,
): Promise<FeatureRead<State>> {
  try {
    return { status: "fulfilled", value: await readConfirmedState() };
  } catch (error) {
    return { status: "rejected", reason: error };
  }
}

function confirmedStateOf<State>(read: FeatureRead<State>): State | null {
  return read.status === "fulfilled" ? read.value.state : null;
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
      const listeningModeRead = await readFeature(PodsControlCli.getListeningMode);
      recordFeatureReads({ listeningMode: listeningModeRead });
      await publishListeningModeSubtitle(confirmedStateOf(listeningModeRead), revision);
    });
  } catch (error) {
    console.error("Failed to coordinate listening-mode refresh", error);
  }
}

export async function refreshConversationAwarenessSubtitle(): Promise<void> {
  try {
    await withSubtitleOperation("conversation-awareness", async (revision) => {
      const conversationAwarenessRead = await readFeature(PodsControlCli.getConversationAwareness);
      recordFeatureReads({ conversationAwareness: conversationAwarenessRead });
      await publishConversationAwarenessSubtitle(confirmedStateOf(conversationAwarenessRead), revision);
    });
  } catch (error) {
    console.error("Failed to coordinate Conversation Awareness refresh", error);
  }
}
