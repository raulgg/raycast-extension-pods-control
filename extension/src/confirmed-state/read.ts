import { readFileSync } from "fs";
import { join } from "path";
import { environment } from "@raycast/api";
import type { ConversationAwarenessState, ListeningModes } from "../features/types";

// Not Raycast's Cache: a Cache object reads its key index only once, another worker's Cache can
// rewrite that index and drop keys, and its file names are opaque, so the Pods Status widget
// couldn't watch it.
export const CONFIRMED_STATE_FILE_NAME = "confirmed-state.json";
export const CONFIRMED_STATE_FORMAT_VERSION = 1;

/** Why a feature's latest read didn't confirm a state. */
export type ReadOutcome =
  "not-connected" | "multiple-devices-connected" | "unavailable" | "not-supported" | "read-failed";

export interface LastConfirmedState<State> {
  state: State;
  confirmedAtEpochMilliseconds: number;
}

export interface FeatureRecord<State> {
  lastConfirmed: LastConfirmedState<State> | null;
  /** Null when the latest read confirmed a state. */
  latestReadOutcome: ReadOutcome | null;
  /** From the latest read that reported one. */
  deviceName: string | null;
  latestReadFinishedAtEpochMilliseconds: number;
}

/** A null feature record means that feature has not been read yet. */
export interface ConfirmedStateStore {
  listeningMode: FeatureRecord<ListeningModes> | null;
  conversationAwareness: FeatureRecord<ConversationAwarenessState> | null;
}

const LISTENING_MODES: readonly string[] = ["off", "transparency", "adaptive", "noise-cancellation"];
const CONVERSATION_AWARENESS_STATES: readonly string[] = ["on", "off"];
const READ_OUTCOMES: readonly string[] = [
  "not-connected",
  "multiple-devices-connected",
  "unavailable",
  "not-supported",
  "read-failed",
];

function createNothingReadStore(): ConfirmedStateStore {
  return { listeningMode: null, conversationAwareness: null };
}

export function confirmedStateFilePath(): string {
  return join(environment.supportPath, CONFIRMED_STATE_FILE_NAME);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEpochMilliseconds(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLastConfirmedState(value: unknown, states: readonly string[]): boolean {
  return (
    value === null ||
    (isObject(value) &&
      typeof value.state === "string" &&
      states.includes(value.state) &&
      isEpochMilliseconds(value.confirmedAtEpochMilliseconds))
  );
}

function isFeatureRecord(value: unknown, states: readonly string[]): boolean {
  if (value === null) return true;
  return (
    isObject(value) &&
    isLastConfirmedState(value.lastConfirmed, states) &&
    (value.latestReadOutcome === null ||
      (typeof value.latestReadOutcome === "string" && READ_OUTCOMES.includes(value.latestReadOutcome))) &&
    (value.deviceName === null || typeof value.deviceName === "string") &&
    isEpochMilliseconds(value.latestReadFinishedAtEpochMilliseconds)
  );
}

function parseConfirmedStateStore(contents: string): ConfirmedStateStore | null {
  const parsed: unknown = JSON.parse(contents);
  if (
    !isObject(parsed) ||
    parsed.formatVersion !== CONFIRMED_STATE_FORMAT_VERSION ||
    !isFeatureRecord(parsed.listeningMode, LISTENING_MODES) ||
    !isFeatureRecord(parsed.conversationAwareness, CONVERSATION_AWARENESS_STATES)
  ) {
    return null;
  }
  return {
    listeningMode: parsed.listeningMode as FeatureRecord<ListeningModes> | null,
    conversationAwareness: parsed.conversationAwareness as FeatureRecord<ConversationAwarenessState> | null,
  };
}

/**
 * Read the last confirmed state of each feature. A missing, malformed, or unknown-format file
 * reads as nothing read yet, so this never throws.
 */
export function readConfirmedStateStore(): ConfirmedStateStore {
  try {
    return parseConfirmedStateStore(readFileSync(confirmedStateFilePath(), "utf8")) ?? createNothingReadStore();
  } catch {
    return createNothingReadStore();
  }
}

/** When the newer of the two features' latest reads finished, or null when nothing has been read yet. */
export function getLatestReadFinishedAtEpochMilliseconds(store: ConfirmedStateStore): number | null {
  const readTimes = [store.listeningMode, store.conversationAwareness].flatMap((record) =>
    record ? [record.latestReadFinishedAtEpochMilliseconds] : [],
  );
  return readTimes.length > 0 ? Math.max(...readTimes) : null;
}
