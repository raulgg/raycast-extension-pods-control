import {
  isConversationAwarenessState,
  type ConfirmedStateReport,
  type ConversationAwarenessState,
  type ListeningModes,
} from "../features/types";
import { CliError, CliStatusError } from "./errors";
import { runCliResource, runCliStatus } from "./transport";
import type { DeviceStatus, FeatureReading } from "../features/device-status";
import type {
  CliListeningMode,
  CliResourceOrInterruptedPayload,
  CliResourcePayload,
  CliStatusDevice,
  CliStatusPayload,
} from "./types";

const CLI_MODE_TOKENS: Record<ListeningModes, CliListeningMode> = {
  off: "off",
  "noise-cancellation": "noise-cancellation",
  transparency: "transparency",
  adaptive: "adaptive",
};

const EXTENSION_MODES: Record<CliListeningMode, ListeningModes> = {
  off: "off",
  transparency: "transparency",
  adaptive: "adaptive",
  "noise-cancellation": "noise-cancellation",
};

function isCliListeningMode(value: string): value is CliListeningMode {
  return Object.hasOwn(EXTENSION_MODES, value);
}

function parseListeningMode(value: string | null | undefined): ListeningModes | null {
  return typeof value === "string" && isCliListeningMode(value) ? EXTENSION_MODES[value] : null;
}

function parseConversationAwarenessState(value: string | null | undefined): ConversationAwarenessState | null {
  return isConversationAwarenessState(value) ? value : null;
}

export function extractListeningModeReport(
  payload: CliResourceOrInterruptedPayload | null,
): ConfirmedStateReport<ListeningModes> | null {
  if (payload === null) return null;
  const mode = parseListeningMode(payload.listeningMode);
  return mode ? { state: mode, deviceName: payload.device || null } : null;
}

export function extractConversationAwarenessReport(
  payload: CliResourceOrInterruptedPayload | null,
): ConfirmedStateReport<ConversationAwarenessState> | null {
  if (payload === null) return null;
  const state = parseConversationAwarenessState(payload.conversationAwareness);
  return state ? { state, deviceName: payload.device || null } : null;
}

function requireListeningMode(payload: CliResourcePayload): ConfirmedStateReport<ListeningModes> {
  const report = extractListeningModeReport(payload);
  if (!report) {
    throw new CliError("invalid-response", payload, "The pods-control CLI returned an invalid listening mode.");
  }
  return report;
}

function requireConversationAwareness(payload: CliResourcePayload): ConfirmedStateReport<ConversationAwarenessState> {
  const report = extractConversationAwarenessReport(payload);
  if (!report) {
    throw new CliError(
      "invalid-response",
      payload,
      "The pods-control CLI returned an invalid Conversation Awareness state.",
    );
  }
  return report;
}

function chooseDevice(devices: CliStatusDevice[]): CliStatusDevice | undefined {
  return devices.length === 1 ? devices[0] : devices.find((device) => device.isSelectedAudioOutput === true);
}

// The CLI still lists the devices when read-error means every field of every device failed.
function chooseDeviceFromReadError(error: unknown): CliStatusDevice | undefined {
  if (!(error instanceof CliStatusError) || error.code !== "read-error") return undefined;
  return chooseDevice(error.statusPayload.devices);
}

async function readStatusDevice(): Promise<CliStatusDevice> {
  let payload: CliStatusPayload;
  try {
    payload = await runCliStatus();
  } catch (error) {
    const device = chooseDeviceFromReadError(error);
    if (device) return device;
    throw error;
  }

  const device = chooseDevice(payload.devices);
  if (!device) throw new CliStatusError("ambiguous-device", payload);
  return device;
}

function createFeatureReading<State>(
  value: string | null | undefined,
  readError: string | undefined,
  parseState: (value: string) => State | null,
): FeatureReading<State> {
  if (value === undefined) return { outcome: "not-supported" };
  if (value === null) return { outcome: readError === undefined ? "unavailable" : "read-failed" };
  const state = parseState(value);
  return state === null ? { outcome: "read-failed" } : { outcome: "confirmed", state };
}

export async function getDeviceStatus(): Promise<DeviceStatus> {
  const { device, isSelectedAudioOutput, listeningMode, conversationAwareness, errors } = await readStatusDevice();
  return {
    deviceName: device,
    isConfirmedAudioOutput: isSelectedAudioOutput === true,
    listeningMode: createFeatureReading(listeningMode, errors?.listeningMode, parseListeningMode),
    conversationAwareness: createFeatureReading(
      conversationAwareness,
      errors?.conversationAwareness,
      parseConversationAwarenessState,
    ),
  };
}

export async function setListeningMode(mode: ListeningModes): Promise<ConfirmedStateReport<ListeningModes>> {
  try {
    const payload = await runCliResource(["listening-mode", "set", CLI_MODE_TOKENS[mode]]);
    const confirmedReport = requireListeningMode(payload);
    if (confirmedReport.state !== mode) {
      throw new CliError("no-op", payload);
    }
    return confirmedReport;
  } catch (error) {
    if (error instanceof CliError && error.code === "no-op") {
      const noOpReport = extractListeningModeReport(error.payload);
      if (noOpReport?.state === mode) return noOpReport;
    }
    throw error;
  }
}

export async function cycleListeningMode(modes?: ListeningModes[]): Promise<ConfirmedStateReport<ListeningModes>> {
  const args = modes
    ? ["listening-mode", "cycle", "--modes", modes.map((mode) => CLI_MODE_TOKENS[mode]).join(",")]
    : ["listening-mode", "cycle"];
  return requireListeningMode(await runCliResource(args));
}

export async function getConversationAwareness(): Promise<ConfirmedStateReport<ConversationAwarenessState>> {
  const payload = await runCliResource(["conversation-awareness", "get"]);
  if (payload.conversationAwareness === null) {
    throw new CliError("unsupported", payload);
  }
  return requireConversationAwareness(payload);
}

export async function setConversationAwareness(
  state: ConversationAwarenessState,
): Promise<ConfirmedStateReport<ConversationAwarenessState>> {
  try {
    const payload = await runCliResource(["conversation-awareness", "set", state]);
    const confirmedReport = requireConversationAwareness(payload);
    if (confirmedReport.state !== state) {
      throw new CliError("no-op", payload);
    }
    return confirmedReport;
  } catch (error) {
    if (error instanceof CliError && error.code === "no-op") {
      const noOpReport = extractConversationAwarenessReport(error.payload);
      if (noOpReport?.state === state) return noOpReport;
    }
    throw error;
  }
}
