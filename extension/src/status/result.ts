import { CliError, type CliErrorCode } from "../cli/errors";
import type { ConversationAwarenessState, ListeningModes } from "../features/types";

export interface SubtitleDispatchResult {
  listeningMode: PromiseSettledResult<void>;
  conversationAwareness: PromiseSettledResult<void>;
}

export interface StatusRefreshResult {
  listeningMode: PromiseSettledResult<ListeningModes>;
  conversationAwareness: PromiseSettledResult<ConversationAwarenessState>;
  subtitleDispatch: SubtitleDispatchResult;
}

type StatusReads = Pick<StatusRefreshResult, "listeningMode" | "conversationAwareness">;

function rejectedCode(read: PromiseSettledResult<unknown>): CliErrorCode | null {
  if (read.status !== "rejected" || !(read.reason instanceof CliError)) return null;
  return read.reason.code;
}

function isStatusGap(read: PromiseSettledResult<unknown>): boolean {
  const code = rejectedCode(read);
  return code === "unsupported" || code === "no-device";
}

export function totalReadFailureIncludes(result: StatusReads, code: "no-device" | "unavailable"): boolean {
  if (result.listeningMode.status !== "rejected" || result.conversationAwareness.status !== "rejected") return false;

  return rejectedCode(result.listeningMode) === code || rejectedCode(result.conversationAwareness) === code;
}

export function isNotSupportedRead(result: StatusReads): boolean {
  return (
    rejectedCode(result.listeningMode) === "unsupported" && rejectedCode(result.conversationAwareness) === "unsupported"
  );
}

export function isExpectedStatusRead(result: StatusReads): boolean {
  // Not connected wins even when the other read failed for another reason.
  if (totalReadFailureIncludes(result, "no-device") || isNotSupportedRead(result)) return true;

  const reads = [result.listeningMode, result.conversationAwareness];
  const confirmed = reads.some((read) => read.status === "fulfilled");
  return confirmed && reads.every((read) => read.status === "fulfilled" || isStatusGap(read));
}

export function reportedReadFailures(result: StatusReads): Array<{ label: string; reason: unknown }> {
  if (totalReadFailureIncludes(result, "no-device")) return [];

  const failures: Array<{ label: string; reason: unknown }> = [];
  if (result.listeningMode.status === "rejected" && !isStatusGap(result.listeningMode)) {
    failures.push({ label: "Listening Mode", reason: result.listeningMode.reason });
  }
  if (result.conversationAwareness.status === "rejected" && !isStatusGap(result.conversationAwareness)) {
    failures.push({ label: "Conversation Awareness", reason: result.conversationAwareness.reason });
  }
  return failures;
}
