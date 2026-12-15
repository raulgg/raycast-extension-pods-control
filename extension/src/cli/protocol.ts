import type { CliInterruptedPayload, CliResourceOrInterruptedPayload, CliStatusPayload } from "./types";

type CliResource = "listeningMode" | "conversationAwareness";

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

function findCliResource(args: readonly string[]): CliResource | undefined {
  if (args.includes("listening-mode")) return "listeningMode";
  if (args.includes("conversation-awareness")) return "conversationAwareness";
  return undefined;
}

function isKnownResult(result: unknown): result is "ok" | "error" | "no-op" | "interrupted" {
  return result === "ok" || result === "error" || result === "no-op" || result === "interrupted";
}

function hasValidOptionalFeatureFields(value: Record<string, unknown>): boolean {
  if (hasOwn(value, "supportedListeningModes") && !isStringArray(value.supportedListeningModes)) return false;
  if (hasOwn(value, "listeningMode") && !isNullableString(value.listeningMode)) return false;
  if (hasOwn(value, "conversationAwareness") && !isNullableString(value.conversationAwareness)) return false;
  return true;
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

function validateInterruptedPayload(value: Record<string, unknown>): CliInterruptedPayload | null {
  if (value.result !== "interrupted") return null;
  if (!hasOwn(value, "signal") || typeof value.signal !== "number" || !Number.isInteger(value.signal)) return null;
  if (value.signal <= 0) return null;
  if (hasOwn(value, "error")) return null;
  if (hasOwn(value, "device") && !isNullableString(value.device)) return null;
  return value as unknown as CliInterruptedPayload;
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

export function validateCliResourcePayload(
  value: unknown,
  args: readonly string[] = [],
): CliResourceOrInterruptedPayload | null {
  if (!isRecord(value) || !isKnownResult(value.result) || !hasValidOptionalFeatureFields(value)) return null;
  if (value.result === "interrupted") return validateInterruptedPayload(value);

  if (!hasOwn(value, "device") || !isNullableString(value.device)) return null;
  if (hasOwn(value, "signal")) return null;

  if (value.result === "error") {
    if (typeof value.error !== "string" || value.error.length === 0) return null;
  } else if (hasOwn(value, "error")) {
    return null;
  }

  const resource = findCliResource(args);
  // A missing field on success signals a schema mismatch, not a device limitation.
  if (resource && (value.result === "ok" || value.result === "no-op") && !hasOwn(value, resource)) return null;
  return value as unknown as CliResourceOrInterruptedPayload;
}

export function parseCliResourcePayload(
  stdout: string,
  args: readonly string[] = [],
): CliResourceOrInterruptedPayload | null {
  return validateCliResourcePayload(parseJson(stdout), args);
}

export function validateCliStatusPayload(value: unknown): CliStatusPayload | CliInterruptedPayload | null {
  if (!isRecord(value) || !isKnownResult(value.result) || !hasValidOptionalFeatureFields(value)) return null;
  if (value.result === "interrupted") return validateInterruptedPayload(value);
  return isStatusPayload(value) ? (value as unknown as CliStatusPayload) : null;
}

export function parseCliStatusPayload(stdout: string): CliStatusPayload | CliInterruptedPayload | null {
  return validateCliStatusPayload(parseJson(stdout));
}
