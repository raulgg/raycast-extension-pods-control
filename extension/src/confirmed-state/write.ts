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
import type { DeviceReadings, FeatureReading } from "../features/device-status";

type SettledDeviceReadings = PromiseSettledResult<DeviceReadings>;

function classifyConnectionOutcome(settledDeviceReadings: SettledDeviceReadings): ConnectionOutcome | null {
  if (settledDeviceReadings.status === "fulfilled" || !(settledDeviceReadings.reason instanceof CliError)) return null;
  switch (settledDeviceReadings.reason.code) {
    case "no-device":
      return "not-connected";
    case "ambiguous-device":
      return "multiple-devices-connected";
    default:
      return null;
  }
}

function createReadingsFromReadError(error: unknown): DeviceReadings {
  const outcome = error instanceof CliError && error.code === "unavailable" ? "unavailable" : "read-failed";
  return {
    deviceName: null,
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
  settledDeviceReadings: SettledDeviceReadings,
): StatusRecord {
  const readFinishedAtEpochMilliseconds = Date.now();
  const readings =
    settledDeviceReadings.status === "fulfilled"
      ? settledDeviceReadings.value
      : createReadingsFromReadError(settledDeviceReadings.reason);
  const { listeningMode, conversationAwareness } = readings;
  // Without a name, nothing shows that the device is another one.
  const deviceName = readings.deviceName ?? previousRecord?.deviceName ?? null;
  const sameDeviceRecord = previousRecord?.deviceName === deviceName ? previousRecord : null;
  return {
    deviceName,
    connectionOutcome: classifyConnectionOutcome(settledDeviceReadings),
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
export function recordDeviceStatus(settledDeviceReadings: SettledDeviceReadings): void {
  try {
    writeStatusRecord(createNextStatusRecord(readStatusRecord(), settledDeviceReadings));
  } catch (error) {
    console.error("Failed to save the status record", error);
  }
}
