import { mkdirSync, readdirSync } from "fs";
import { join } from "path";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../console";
import { createConfirmedDeviceStatus } from "../fixtures/device-status";
import { fakeTimers } from "../fixtures/fake-timers";
import { createSupportDirectory } from "../fixtures/support-directory";
import type { DeviceReadings } from "@/features/device-status";
import { CliError, type CliErrorCode } from "@/cli/errors";
import { readStatusRecord } from "@/confirmed-state/read";
import { saveDeviceStatusRead, type ConfirmedChange } from "@/confirmed-state/write";

function recordRead(value: DeviceReadings, confirmedChange?: ConfirmedChange) {
  return saveDeviceStatusRead(Promise.resolve(value), confirmedChange);
}

function recordFailure(reason: unknown, confirmedChange?: ConfirmedChange) {
  return saveDeviceStatusRead(Promise.reject(reason), confirmedChange);
}

test("a read saves one device name, one read time and both features", async () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));

  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  expect(readStatusRecord()).toEqual({
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    latestReadFinishedAtEpochMilliseconds: 1_796_999_520_000,
    listeningMode: {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
      latestReadOutcome: "confirmed",
    },
    conversationAwareness: {
      lastConfirmed: { state: "off", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
      latestReadOutcome: "confirmed",
    },
  });
});

test.each(["read-failed", "unavailable"] as const)(
  "a feature whose read is %s keeps its last confirmed state beside a confirmed feature",
  async (outcome) => {
    using support = createSupportDirectory();
    using timers = fakeTimers();
    vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
    await recordRead(createConfirmedDeviceStatus("transparency", "on"));
    vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));

    await recordRead({ ...createConfirmedDeviceStatus("adaptive", "on"), conversationAwareness: { outcome } });

    expect(readStatusRecord()).toEqual({
      deviceName: "AirPods Pro",
      connectionOutcome: null,
      latestReadFinishedAtEpochMilliseconds: 1_796_999_580_000,
      listeningMode: {
        lastConfirmed: { state: "adaptive", confirmedAtEpochMilliseconds: 1_796_999_580_000 },
        latestReadOutcome: "confirmed",
      },
      conversationAwareness: {
        lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
        latestReadOutcome: outcome,
      },
    });
  },
);

test.each<{ name: string; reason: unknown; connectionOutcome: string | null; featureOutcome: string }>([
  {
    name: "no-device as Not connected",
    reason: new CliError("no-device"),
    connectionOutcome: "not-connected",
    featureOutcome: "read-failed",
  },
  {
    name: "ambiguous-device as Multiple devices connected",
    reason: new CliError("ambiguous-device"),
    connectionOutcome: "multiple-devices-connected",
    featureOutcome: "read-failed",
  },
  {
    name: "unavailable as both features Unavailable",
    reason: new CliError("unavailable"),
    connectionOutcome: null,
    featureOutcome: "unavailable",
  },
  ...(["read-error", "invalid-response", "not-installed", "unknown"] as CliErrorCode[]).map((code) => ({
    name: `${code} as a failed read of both features`,
    reason: new CliError(code),
    connectionOutcome: null,
    featureOutcome: "read-failed",
  })),
  {
    name: "an error that is not a CLI error as a failed read of both features",
    reason: new Error("timeout"),
    connectionOutcome: null,
    featureOutcome: "read-failed",
  },
])("records $name and keeps the last confirmed states", async ({ reason, connectionOutcome, featureOutcome }) => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "on"));

  await recordFailure(reason);

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    connectionOutcome,
    listeningMode: { lastConfirmed: { state: "transparency" }, latestReadOutcome: featureOutcome },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: featureOutcome },
  });
});

test("a failed first read records that nothing was confirmed", async () => {
  using support = createSupportDirectory();

  await recordFailure(new CliError("read-error"));

  expect(readStatusRecord()).toMatchObject({
    deviceName: null,
    connectionOutcome: null,
    listeningMode: { lastConfirmed: null, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "read-failed" },
  });
});

test("a read of a device clears an earlier Not connected", async () => {
  using support = createSupportDirectory();
  await recordFailure(new CliError("no-device"));

  await recordRead(createConfirmedDeviceStatus("transparency", "on"));

  expect(readStatusRecord()?.connectionOutcome).toBeNull();
});

test("a read of another device drops the last confirmed states of the old one", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordRead({
    deviceName: "Beats Fit Pro",
    listeningMode: { outcome: "read-failed" },
    conversationAwareness: { outcome: "unavailable" },
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "Beats Fit Pro",
    listeningMode: { lastConfirmed: null, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "unavailable" },
  });
});

test("a read without a device name belongs to the previously saved device", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordRead({
    deviceName: null,
    listeningMode: { outcome: "confirmed", state: "adaptive" },
    conversationAwareness: { outcome: "read-failed" },
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "read-failed" },
  });
});

test("a failed read keeps a feature the device doesn't support as not Supported", async () => {
  using support = createSupportDirectory();
  await recordRead({
    ...createConfirmedDeviceStatus("transparency", "on"),
    conversationAwareness: { outcome: "not-supported" },
  });

  await recordFailure(new CliError("read-error"));

  expect(readStatusRecord()?.conversationAwareness.latestReadOutcome).toBe("not-supported");
});

test.each([
  new CliError("read-error"),
  new CliError("no-device"),
  new CliError("ambiguous-device"),
  new CliError("unavailable"),
  new Error("timeout"),
])("a confirmed change keeps the other feature when the follow-up read rejects with %s", async (reason) => {
  using support = createSupportDirectory();
  await recordRead({
    ...createConfirmedDeviceStatus("transparency", "on"),
    conversationAwareness: { outcome: "not-supported" },
  });

  await recordFailure(reason, { deviceName: "AirPods Pro", feature: "listeningMode", state: "adaptive" });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { latestReadOutcome: "not-supported" },
  });
});

test("a confirmed change that names no device stays on the previously saved device when the follow-up read fails", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordFailure(new CliError("read-error"), { deviceName: null, feature: "listeningMode", state: "adaptive" });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "read-failed" },
  });
});

test("a confirmed change that names another device shows that device when the follow-up read fails", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordFailure(new CliError("read-error"), {
    deviceName: "Beats Fit Pro",
    feature: "listeningMode",
    state: "adaptive",
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "Beats Fit Pro",
    connectionOutcome: null,
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "read-failed" },
  });
});

test("a confirmed change leaves a follow-up read of another device as it is", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordRead(createConfirmedDeviceStatus("transparency", "on", "Beats Fit Pro"), {
    deviceName: "AirPods Pro",
    feature: "listeningMode",
    state: "adaptive",
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "Beats Fit Pro",
    listeningMode: { lastConfirmed: { state: "transparency" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: "confirmed" },
  });
});

test("a confirmed change is saved when a follow-up read of another device read neither feature", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordRead(
    {
      deviceName: "Beats Fit Pro",
      listeningMode: { outcome: "read-failed" },
      conversationAwareness: { outcome: "read-failed" },
    },
    { deviceName: "AirPods Pro", feature: "listeningMode", state: "adaptive" },
  );

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "read-failed" },
  });
});

test("a confirmed change wins over a follow-up read of the same device", async () => {
  using support = createSupportDirectory();
  await recordRead(createConfirmedDeviceStatus("transparency", "off"));

  await recordRead(createConfirmedDeviceStatus("off", "on"), {
    deviceName: "AirPods Pro",
    feature: "listeningMode",
    state: "adaptive",
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: "confirmed" },
  });
});

test("a write leaves no temporary file behind", async () => {
  using support = createSupportDirectory();

  await recordRead(createConfirmedDeviceStatus("off", "on"));
  await recordFailure(new CliError("unavailable"));

  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});

test("a failed write is logged and never throws", async () => {
  using support = createSupportDirectory();
  mkdirSync(join(support.path, "confirmed-state.json"));
  expectConsoleError(
    "Failed to save the status record",
    expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
  );
  const value = createConfirmedDeviceStatus("off", "on");

  await expect(recordRead(value)).resolves.toEqual({ status: "fulfilled", value });

  expect(readStatusRecord()).toBeNull();
  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});
