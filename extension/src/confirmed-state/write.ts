import { mkdirSync } from "fs";
import { environment } from "@raycast/api";
import { CliError } from "../cli/errors";
import { writeFileAtomically } from "../files/write-file-atomically";
import {
  CONFIRMED_STATE_FORMAT_VERSION,
  confirmedStateFilePath,
  type ConnectionOutcome,
  type FeatureRecord,
  type StatusRecord,
} from "./format";
import { readStatusRecord } from "./read";
import type { DeviceStatus, FeatureReading, SettledDeviceStatus } from "../features/device-status";

function classifyConnectionOutcome(settledDeviceStatus: SettledDeviceStatus): ConnectionOutcome | null {
  if (settledDeviceStatus.status === "fulfilled" || !(settledDeviceStatus.reason instanceof CliError)) return null;
  switch (settledDeviceStatus.reason.code) {
    case "no-device":
      return "not-connected";
    case "ambiguous-device":
      return "multiple-devices-connected";
    default:
      return null;
  }
}

function createDeviceStatusFromReadError(error: unknown): DeviceStatus {
  const outcome = error instanceof CliError && error.code === "unavailable" ? "unavailable" : "read-failed";
  return {
    deviceName: null,
    isConfirmedAudioOutput: false,
    listeningMode: { outcome },
    conversationAwareness: { outcome },
  };
}

function createNextFeatureRecord<State>(
  previousRecord: FeatureRecord<State> | undefined,
  reading: FeatureReading<State>,
  readFinishedAtEpochMilliseconds: number,
): FeatureRecord<State> {
  if (reading.outcome === "confirmed") {
    return {
      lastConfirmed: { state: reading.state, confirmedAtEpochMilliseconds: readFinishedAtEpochMilliseconds },
      latestReadOutcome: "confirmed",
    };
  }
  // A failed read doesn't change what the device supports.
  const isStillNotSupported =
    reading.outcome === "read-failed" && previousRecord?.latestReadOutcome === "not-supported";
  return {
    lastConfirmed: previousRecord?.lastConfirmed ?? null,
    latestReadOutcome: isStillNotSupported ? "not-supported" : reading.outcome,
  };
}

function createNextStatusRecord(
  previousRecord: StatusRecord | null,
  settledDeviceStatus: SettledDeviceStatus,
): StatusRecord {
  const readFinishedAtEpochMilliseconds = Date.now();
  const deviceStatus =
    settledDeviceStatus.status === "fulfilled"
      ? settledDeviceStatus.value
      : createDeviceStatusFromReadError(settledDeviceStatus.reason);
  const { listeningMode, conversationAwareness } = deviceStatus;
  // Without a name, nothing shows that the device is another one.
  const deviceName = deviceStatus.deviceName ?? previousRecord?.deviceName ?? null;
  const sameDeviceRecord = previousRecord?.deviceName === deviceName ? previousRecord : null;
  return {
    deviceName,
    connectionOutcome: classifyConnectionOutcome(settledDeviceStatus),
    latestReadFinishedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
    listeningMode: createNextFeatureRecord(
      sameDeviceRecord?.listeningMode,
      listeningMode,
      readFinishedAtEpochMilliseconds,
    ),
    conversationAwareness: createNextFeatureRecord(
      sameDeviceRecord?.conversationAwareness,
      conversationAwareness,
      readFinishedAtEpochMilliseconds,
    ),
  };
}

function writeStatusRecord(statusRecord: StatusRecord): void {
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileAtomically(
    confirmedStateFilePath(),
    JSON.stringify({ formatVersion: CONFIRMED_STATE_FORMAT_VERSION, ...statusRecord }),
  );
}

// Hold the operation lock across the read and write so concurrent changes cannot erase each other.
export function recordDeviceStatus(settledDeviceStatus: SettledDeviceStatus): void {
  try {
    writeStatusRecord(createNextStatusRecord(readStatusRecord(), settledDeviceStatus));
  } catch (error) {
    console.error("Failed to save the status record", error);
  }
}
