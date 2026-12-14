import type { CliPayload } from "./types";

export type CliResource = "listeningMode" | "conversationAwareness";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function deviceNameFromPayload(payload: CliPayload | null): string | null {
  const device = payload && "device" in payload ? payload.device : null;
  return typeof device === "string" && device.length > 0 ? device : null;
}

function resourceForArgs(args: readonly string[]): CliResource | undefined {
  if (args.includes("listening-mode")) return "listeningMode";
  if (args.includes("conversation-awareness")) return "conversationAwareness";
  return undefined;
}

function isStatusDevice(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.device === "string" &&
    value.device.length > 0 &&
    (value.isSelectedAudioOutput === null || typeof value.isSelectedAudioOutput === "boolean") &&
    (!hasOwn(value, "listeningMode") || isNullableString(value.listeningMode)) &&
    (!hasOwn(value, "conversationAwareness") || isNullableString(value.conversationAwareness)) &&
    (!hasOwn(value, "errors") || isRecord(value.errors))
  );
}

function isStatusPayload(value: Record<string, unknown>): boolean {
  if (!Array.isArray(value.devices) || !value.devices.every(isStatusDevice)) return false;
  if (value.result === "error") return typeof value.error === "string" && value.error.length > 0;
  return value.result === "ok" && value.devices.length > 0;
}

export function validateCliPayload(value: unknown, args: readonly string[] = []): CliPayload | null {
  if (!isRecord(value)) return null;

  const result = value.result;
  if (result !== "ok" && result !== "error" && result !== "no-op" && result !== "interrupted") return null;

  if (hasOwn(value, "supportedListeningModes") && !isStringArray(value.supportedListeningModes)) return null;
  if (hasOwn(value, "listeningMode") && !isNullableString(value.listeningMode)) return null;
  if (hasOwn(value, "conversationAwareness") && !isNullableString(value.conversationAwareness)) return null;
  if (result === "interrupted") {
    if (!hasOwn(value, "signal") || typeof value.signal !== "number" || !Number.isInteger(value.signal)) return null;
    if (value.signal <= 0) return null;
    if (hasOwn(value, "error")) return null;
    if (hasOwn(value, "device") && !isNullableString(value.device)) return null;
    return value as unknown as CliPayload;
  }

  if (args[0] === "status") return isStatusPayload(value) ? (value as unknown as CliPayload) : null;

  if (!hasOwn(value, "device") || !isNullableString(value.device)) return null;
  if (hasOwn(value, "signal")) return null;

  if (result === "error") {
    if (typeof value.error !== "string" || value.error.length === 0) return null;
  } else if (hasOwn(value, "error")) {
    return null;
  }

  const resource = resourceForArgs(args);
  // A missing field on success signals a schema mismatch, not a device limitation.
  if (resource && (result === "ok" || result === "no-op") && !hasOwn(value, resource)) return null;
  return value as unknown as CliPayload;
}

export function parseCliPayload(stdout: string, args: readonly string[] = []): CliPayload | null {
  try {
    const parsed: unknown = JSON.parse(stdout);
    return validateCliPayload(parsed, args);
  } catch {
    return null;
  }
}
