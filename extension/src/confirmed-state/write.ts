import { randomUUID } from "crypto";
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { environment } from "@raycast/api";
import { CliError } from "../cli/errors";
import { deviceNameFromPayload } from "../cli/protocol";
import {
  CONFIRMED_STATE_FORMAT_VERSION,
  confirmedStateFilePath,
  type ConfirmedStateStore,
  type FeatureRecord,
  type ReadOutcome,
} from "./format";
import { readConfirmedStateStore } from "./read";
import type { ConfirmedRead, ConversationAwarenessState, ListeningModes } from "../features/types";

/** A feature's read: its confirmed state, or the error the read threw. */
export type FeatureRead<State> = PromiseSettledResult<ConfirmedRead<State>>;

/** The reads to record. A feature left out keeps its record. */
export interface FeatureReads {
  listeningMode?: FeatureRead<ListeningModes>;
  conversationAwareness?: FeatureRead<ConversationAwarenessState>;
}

function classifyReadError(error: unknown): ReadOutcome {
  if (!(error instanceof CliError)) return "read-failed";
  switch (error.code) {
    case "no-device":
      return "not-connected";
    case "ambiguous-device":
      return "multiple-devices-connected";
    case "unavailable":
      return "unavailable";
    case "unsupported":
      return "not-supported";
    default:
      return "read-failed";
  }
}

function deviceNameFromReadError(error: unknown): string | null {
  return error instanceof CliError ? deviceNameFromPayload(error.payload) : null;
}

function updateFeatureRecord<State>(
  previousRecord: FeatureRecord<State> | null,
  read: FeatureRead<State>,
  readFinishedAtEpochMilliseconds: number,
): FeatureRecord<State> {
  if (read.status === "fulfilled") {
    return {
      lastConfirmed: { state: read.value.state, confirmedAtEpochMilliseconds: readFinishedAtEpochMilliseconds },
      latestReadOutcome: null,
      deviceName: read.value.deviceName ?? previousRecord?.deviceName ?? null,
      latestReadFinishedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
    };
  }
  return {
    lastConfirmed: previousRecord?.lastConfirmed ?? null,
    latestReadOutcome: classifyReadError(read.reason),
    deviceName: deviceNameFromReadError(read.reason) ?? previousRecord?.deviceName ?? null,
    latestReadFinishedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
  };
}

function writeConfirmedStateStoreAtomically(store: ConfirmedStateStore): void {
  mkdirSync(environment.supportPath, { recursive: true });
  const storePath = confirmedStateFilePath();
  // Commands and widgets are worker threads in one process, so process.pid can't name the file.
  const temporaryPath = `${storePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryPath, JSON.stringify({ formatVersion: CONFIRMED_STATE_FORMAT_VERSION, ...store }), {
      encoding: "utf8",
      mode: 0o600,
    });
    renameSync(temporaryPath, storePath);
  } catch (error) {
    try {
      unlinkSync(temporaryPath);
    } catch {
      // The temporary file may not have been created before the write failed.
    }
    throw error;
  }
}

/**
 * Record each feature's read as the last confirmed state for the Pods Status widget. Call it only
 * under the operation lock, so the last write is always the newest read. A failed write is logged
 * and never fails the caller.
 */
export function recordFeatureReads(reads: FeatureReads): void {
  try {
    const readFinishedAtEpochMilliseconds = Date.now();
    const store = readConfirmedStateStore();
    writeConfirmedStateStoreAtomically({
      listeningMode: reads.listeningMode
        ? updateFeatureRecord(store.listeningMode, reads.listeningMode, readFinishedAtEpochMilliseconds)
        : store.listeningMode,
      conversationAwareness: reads.conversationAwareness
        ? updateFeatureRecord(store.conversationAwareness, reads.conversationAwareness, readFinishedAtEpochMilliseconds)
        : store.conversationAwareness,
    });
  } catch (error) {
    console.error("Failed to record the last confirmed state", error);
  }
}
