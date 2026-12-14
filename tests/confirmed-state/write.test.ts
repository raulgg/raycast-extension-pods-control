import { mkdirSync, readdirSync } from "fs";
import { join } from "path";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../console";
import { createConfirmedDeviceStatus } from "../fixtures/device-status";
import { fakeTimers } from "../fixtures/fake-timers";
import { createSupportDirectory } from "../fixtures/support-directory";
import { CliError, type CliErrorCode } from "@/cli/errors";
import { readStatusRecord } from "@/confirmed-state/read";
import { recordDeviceStatus } from "@/confirmed-state/write";

test("a read saves one device name, one read time and both features", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));

  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "off") });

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
  (outcome) => {
    using support = createSupportDirectory();
    using timers = fakeTimers();
    vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
    recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "on") });
    vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));

    recordDeviceStatus({
      status: "fulfilled",
      value: { ...createConfirmedDeviceStatus("adaptive", "on"), conversationAwareness: { outcome } },
    });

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
])("records $name and keeps the last confirmed states", ({ reason, connectionOutcome, featureOutcome }) => {
  using support = createSupportDirectory();
  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "on") });

  recordDeviceStatus({ status: "rejected", reason });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    connectionOutcome,
    listeningMode: { lastConfirmed: { state: "transparency" }, latestReadOutcome: featureOutcome },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: featureOutcome },
  });
});

test("a failed first read records that nothing was confirmed", () => {
  using support = createSupportDirectory();

  recordDeviceStatus({ status: "rejected", reason: new CliError("read-error") });

  expect(readStatusRecord()).toMatchObject({
    deviceName: null,
    connectionOutcome: null,
    listeningMode: { lastConfirmed: null, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "read-failed" },
  });
});

test("a read of a device clears an earlier Not connected", () => {
  using support = createSupportDirectory();
  recordDeviceStatus({ status: "rejected", reason: new CliError("no-device") });

  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "on") });

  expect(readStatusRecord()?.connectionOutcome).toBeNull();
});

test("a read of another device drops the last confirmed states of the old one", () => {
  using support = createSupportDirectory();
  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "off") });

  recordDeviceStatus({
    status: "fulfilled",
    value: {
      deviceName: "Beats Fit Pro",
      isConfirmedAudioOutput: false,
      listeningMode: { outcome: "read-failed" },
      conversationAwareness: { outcome: "unavailable" },
    },
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "Beats Fit Pro",
    listeningMode: { lastConfirmed: null, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "unavailable" },
  });
});

test("a change confirmed without a device name belongs to the previously saved device", () => {
  using support = createSupportDirectory();
  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "off") });

  recordDeviceStatus({
    status: "fulfilled",
    value: {
      deviceName: null,
      isConfirmedAudioOutput: false,
      listeningMode: { outcome: "confirmed", state: "adaptive" },
      conversationAwareness: { outcome: "read-failed" },
    },
  });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "read-failed" },
  });
});

test("a failed read keeps a feature the device doesn't support as not Supported", () => {
  using support = createSupportDirectory();
  recordDeviceStatus({
    status: "fulfilled",
    value: {
      ...createConfirmedDeviceStatus("transparency", "on"),
      conversationAwareness: { outcome: "not-supported" },
    },
  });

  recordDeviceStatus({ status: "rejected", reason: new CliError("read-error") });

  expect(readStatusRecord()?.conversationAwareness.latestReadOutcome).toBe("not-supported");
});

test("a write leaves no temporary file behind", () => {
  using support = createSupportDirectory();

  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("off", "on") });
  recordDeviceStatus({ status: "rejected", reason: new CliError("unavailable") });

  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});

test("a failed write is logged and never throws", () => {
  using support = createSupportDirectory();
  mkdirSync(join(support.path, "confirmed-state.json"));
  expectConsoleError(
    "Failed to save the status record",
    expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
  );

  const recordRead = () => recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("off", "on") });

  expect(recordRead).not.toThrow();
  expect(readStatusRecord()).toBeNull();
  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});
