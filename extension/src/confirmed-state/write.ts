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
import type { ConversationAwarenessState, ListeningModes } from "../features/types";

type SettledDeviceStatus = PromiseSettledResult<DeviceReadings>;

/** The device a change was made on, and the one feature it confirmed. */
export type ConfirmedChange =
  | { deviceName: string | null; feature: "listeningMode"; state: ListeningModes }
  | { deviceName: string | null; feature: "conversationAwareness"; state: ConversationAwarenessState };

const READ_FAILED: FeatureReading<never> = { outcome: "read-failed" };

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

function overlayConfirmedChange(
  deviceReadings: DeviceReadings | null,
  confirmedChange: ConfirmedChange,
): DeviceReadings {
  const deviceName = confirmedChange.deviceName ?? deviceReadings?.deviceName ?? null;
  if (confirmedChange.feature === "listeningMode") {
    return {
      deviceName,
      listeningMode: { outcome: "confirmed", state: confirmedChange.state },
      conversationAwareness: deviceReadings?.conversationAwareness ?? READ_FAILED,
    };
  }
  return {
    deviceName,
    listeningMode: deviceReadings?.listeningMode ?? READ_FAILED,
    conversationAwareness: { outcome: "confirmed", state: confirmedChange.state },
  };
}

function resolveNextReadings(
  settledDeviceStatus: SettledDeviceStatus,
  confirmedChange?: ConfirmedChange,
): { deviceReadings: DeviceReadings; connectionOutcome: ConnectionOutcome | null } {
  if (!confirmedChange) {
    return {
      deviceReadings:
        settledDeviceStatus.status === "fulfilled"
          ? settledDeviceStatus.value
          : createReadingsFromReadError(settledDeviceStatus.reason),
      connectionOutcome: classifyConnectionOutcome(settledDeviceStatus),
    };
  }

  const deviceReadings = settledDeviceStatus.status === "fulfilled" ? settledDeviceStatus.value : null;
  // Two different names may or may not be the same device, so keep a read that produced a feature.
  const isDifferentDevice =
    deviceReadings !== null &&
    confirmedChange.deviceName !== null &&
    deviceReadings.deviceName !== null &&
    confirmedChange.deviceName !== deviceReadings.deviceName;
  const hasNonFailedFeatureOutcome =
    deviceReadings !== null &&
    (deviceReadings.listeningMode.outcome !== "read-failed" ||
      deviceReadings.conversationAwareness.outcome !== "read-failed");
  if (deviceReadings && isDifferentDevice && hasNonFailedFeatureOutcome) {
    return { deviceReadings, connectionOutcome: null };
  }

  // macOS can still report the old state right after a change, so the change wins.
  // A rejected follow-up is not a connection outcome and does not clear the other feature.
  return {
    deviceReadings: overlayConfirmedChange(isDifferentDevice ? null : deviceReadings, confirmedChange),
    connectionOutcome: null,
  };
}

function createNextStatusRecord(
  previousRecord: StatusRecord | null,
  settledDeviceStatus: SettledDeviceStatus,
  confirmedChange?: ConfirmedChange,
): StatusRecord {
  const readFinishedAtEpochMilliseconds = Date.now();
  const { deviceReadings, connectionOutcome } = resolveNextReadings(settledDeviceStatus, confirmedChange);
  const { listeningMode, conversationAwareness } = deviceReadings;
  // Without a name, nothing shows that the device is another one.
  const deviceName = deviceReadings.deviceName ?? previousRecord?.deviceName ?? null;
  const sameDeviceRecord = previousRecord?.deviceName === deviceName ? previousRecord : null;
  return {
    deviceName,
    connectionOutcome,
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

function settlePromise<Status>(deviceStatusRead: Promise<Status>): Promise<PromiseSettledResult<Status>> {
  return deviceStatusRead.then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason: unknown) => ({ status: "rejected" as const, reason }),
  );
}

// Hold the operation lock across the read and the save so concurrent changes cannot erase each other.
// The caller starts deviceStatusRead inside that lock. A rejected read is returned, not thrown.
// A failed save is logged and does not discard that settled read.
export async function saveDeviceStatusRead<Status extends DeviceReadings = DeviceReadings>(
  deviceStatusRead: Promise<Status>,
  confirmedChange?: ConfirmedChange,
): Promise<PromiseSettledResult<Status>> {
  const settledDeviceStatus = await settlePromise(deviceStatusRead);
  try {
    writeStatusRecord(createNextStatusRecord(readStatusRecord(), settledDeviceStatus, confirmedChange));
  } catch (error) {
    console.error("Failed to save the status record", error);
  }
  return settledDeviceStatus;
}
