import { join } from "path";
import { environment } from "@raycast/api";
import { FEATURE_READ_OUTCOMES, type FeatureReadOutcome } from "../features/device-status";
import {
  isConversationAwarenessState,
  isListeningMode,
  type ConversationAwarenessState,
  type ListeningModes,
} from "../features/types";

// Commands and the Pods Status widget need a shared path the widget can watch.
export const CONFIRMED_STATE_FILE_NAME = "confirmed-state.json";
export const CONFIRMED_STATE_FORMAT_VERSION = 2;

const CONNECTION_OUTCOMES = ["not-connected", "multiple-devices-connected"] as const;

export type ConnectionOutcome = (typeof CONNECTION_OUTCOMES)[number];

export interface LastConfirmedState<State> {
  state: State;
  confirmedAtEpochMilliseconds: number;
}

export interface FeatureRecord<State> {
  lastConfirmed: LastConfirmedState<State> | null;
  latestReadOutcome: FeatureReadOutcome;
}

export interface StatusRecord {
  deviceName: string | null;
  /** Null unless the latest read found no device, or several and none to choose. */
  connectionOutcome: ConnectionOutcome | null;
  latestReadFinishedAtEpochMilliseconds: number;
  listeningMode: FeatureRecord<ListeningModes>;
  conversationAwareness: FeatureRecord<ConversationAwarenessState>;
}

export function confirmedStateFilePath(): string {
  return join(environment.supportPath, CONFIRMED_STATE_FILE_NAME);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEpochMilliseconds(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLastConfirmedState<State>(
  value: unknown,
  isState: (state: unknown) => state is State,
): value is LastConfirmedState<State> {
  return isRecord(value) && isState(value.state) && isEpochMilliseconds(value.confirmedAtEpochMilliseconds);
}

function isFeatureRecord<State>(
  value: unknown,
  isState: (state: unknown) => state is State,
): value is FeatureRecord<State> {
  return (
    isRecord(value) &&
    (value.lastConfirmed === null || isLastConfirmedState(value.lastConfirmed, isState)) &&
    (FEATURE_READ_OUTCOMES as readonly unknown[]).includes(value.latestReadOutcome)
  );
}

function isStatusRecord(value: unknown): value is StatusRecord {
  return (
    isRecord(value) &&
    (value.deviceName === null || typeof value.deviceName === "string") &&
    (value.connectionOutcome === null ||
      (CONNECTION_OUTCOMES as readonly unknown[]).includes(value.connectionOutcome)) &&
    isEpochMilliseconds(value.latestReadFinishedAtEpochMilliseconds) &&
    isFeatureRecord(value.listeningMode, isListeningMode) &&
    isFeatureRecord(value.conversationAwareness, isConversationAwarenessState)
  );
}

export function parseStatusRecord(contents: string): StatusRecord | null {
  const parsed: unknown = JSON.parse(contents);
  if (!isRecord(parsed)) return null;
  const { formatVersion, ...statusRecord } = parsed;
  return formatVersion === CONFIRMED_STATE_FORMAT_VERSION && isStatusRecord(statusRecord) ? statusRecord : null;
}
