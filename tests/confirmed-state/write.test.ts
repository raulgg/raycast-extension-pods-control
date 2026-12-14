import { mkdirSync, readdirSync } from "fs";
import { join } from "path";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../console";
import { fakeTimers } from "../fixtures/fake-timers";
import { createSupportDirectory } from "../fixtures/support-directory";
import { CliError, type CliErrorCode } from "@/cli/errors";
import { readConfirmedStateStore } from "@/confirmed-state/read";
import { recordSettledConfirmedStateReports } from "@/confirmed-state/write";

test("a failed read keeps the last confirmed state and records its outcome and read time", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "noise-cancellation", deviceName: "AirPods Pro" } },
  });
  vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));

  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason: new CliError("read-error") } });

  expect(readConfirmedStateStore()).toEqual({
    listeningMode: {
      lastConfirmed: { state: "noise-cancellation", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
      latestReadOutcome: "read-failed",
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: 1_796_999_580_000,
    },
    conversationAwareness: null,
  });
});

test("a confirmed read clears the outcome of an earlier read", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "rejected", reason: new CliError("no-device") },
  });

  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: null } },
  });

  expect(readConfirmedStateStore().conversationAwareness).toEqual({
    lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
    latestReadOutcome: null,
    deviceName: null,
    latestReadFinishedAtEpochMilliseconds: 1_796_999_520_000,
  });
});

test("a read that reports no device name keeps the device name of an earlier read", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: {
      status: "rejected",
      reason: new CliError("unavailable", { result: "error", device: "Beats Fit Pro" }),
    },
  });

  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason: new CliError("no-device") } });

  expect(readConfirmedStateStore().listeningMode).toMatchObject({
    latestReadOutcome: "not-connected",
    deviceName: "Beats Fit Pro",
  });
});

test("a write changes only the features it was given", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });
  vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));

  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "AirPods Pro" } },
  });

  expect(readConfirmedStateStore()).toEqual({
    listeningMode: {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: 1_796_999_520_000,
    },
    conversationAwareness: {
      lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: 1_796_999_580_000 },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: 1_796_999_580_000,
    },
  });
});

test("a failed read that names another device discards the last confirmed state", () => {
  using support = createSupportDirectory();
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
  });

  recordSettledConfirmedStateReports({
    listeningMode: {
      status: "rejected",
      reason: new CliError("read-error", { result: "error", device: "Beats Fit Pro" }),
    },
  });

  expect(readConfirmedStateStore().listeningMode).toMatchObject({
    lastConfirmed: null,
    latestReadOutcome: "read-failed",
    deviceName: "Beats Fit Pro",
  });
});

test("a confirmed state for another device discards the other feature's record", () => {
  using support = createSupportDirectory();
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });

  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "Beats Fit Pro" } },
  });

  expect(readConfirmedStateStore()).toMatchObject({
    listeningMode: null,
    conversationAwareness: { lastConfirmed: { state: "on" }, deviceName: "Beats Fit Pro" },
  });
});

test("a status refresh that confirms one feature for another device discards the last confirmed state of a feature that timed out", () => {
  using support = createSupportDirectory();
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });

  recordSettledConfirmedStateReports({
    listeningMode: { status: "rejected", reason: new Error("timeout") },
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "Beats Fit Pro" } },
  });

  expect(readConfirmedStateStore()).toMatchObject({
    listeningMode: { lastConfirmed: null, latestReadOutcome: "read-failed", deviceName: null },
    conversationAwareness: { lastConfirmed: { state: "on" }, deviceName: "Beats Fit Pro" },
  });
});

test("a read that names a device keeps a record without a device name", () => {
  using support = createSupportDirectory();
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: null } },
  });

  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "Beats Fit Pro" } },
  });

  expect(readConfirmedStateStore().listeningMode?.lastConfirmed?.state).toBe("transparency");
});

test.each<{ name: string; reason: unknown; outcome: string }>([
  { name: "no-device as Not connected", reason: new CliError("no-device"), outcome: "not-connected" },
  {
    name: "ambiguous-device as Multiple devices connected",
    reason: new CliError("ambiguous-device"),
    outcome: "multiple-devices-connected",
  },
  { name: "unavailable as Unavailable", reason: new CliError("unavailable"), outcome: "unavailable" },
  { name: "unsupported as not Supported", reason: new CliError("unsupported"), outcome: "not-supported" },
  ...(["read-error", "state-uncertain", "invalid-response", "not-installed", "unknown"] as CliErrorCode[]).map(
    (code) => ({ name: `${code} as a failed read`, reason: new CliError(code), outcome: "read-failed" }),
  ),
  { name: "an error that is not a CLI error as a failed read", reason: new Error("timeout"), outcome: "read-failed" },
])("records $name", ({ reason, outcome }) => {
  using support = createSupportDirectory();

  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason } });

  expect(readConfirmedStateStore().listeningMode?.latestReadOutcome).toBe(outcome);
});

test("Conversation Awareness is Unavailable when no-device accompanies a confirmed listening mode", () => {
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "AirPods Pro" } },
  });
  vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));

  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "adaptive", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "rejected", reason: new CliError("no-device") },
  });

  expect(readConfirmedStateStore()).toEqual({
    listeningMode: {
      lastConfirmed: { state: "adaptive", confirmedAtEpochMilliseconds: 1_796_999_580_000 },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: 1_796_999_580_000,
    },
    conversationAwareness: {
      lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
      latestReadOutcome: "unavailable",
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: 1_796_999_580_000,
    },
  });
});

test.each([
  {
    name: "the listening mode read also returns no-device",
    listeningModeReason: new CliError("no-device"),
  },
  {
    name: "the listening mode read fails",
    listeningModeReason: new CliError("read-error"),
  },
])("Conversation Awareness no-device is Not connected when $name", ({ listeningModeReason }) => {
  using support = createSupportDirectory();

  recordSettledConfirmedStateReports({
    listeningMode: { status: "rejected", reason: listeningModeReason },
    conversationAwareness: { status: "rejected", reason: new CliError("no-device") },
  });

  expect(readConfirmedStateStore().conversationAwareness?.latestReadOutcome).toBe("not-connected");
});

test("Conversation Awareness no-device is Not connected when only an earlier read confirmed the listening mode", () => {
  using support = createSupportDirectory();
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "adaptive", deviceName: "AirPods Pro" } },
  });

  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "rejected", reason: new CliError("no-device") },
  });

  expect(readConfirmedStateStore().conversationAwareness?.latestReadOutcome).toBe("not-connected");
});

test("Conversation Awareness ambiguous-device stays Multiple devices connected beside a confirmed listening mode", () => {
  using support = createSupportDirectory();

  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "adaptive", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "rejected", reason: new CliError("ambiguous-device") },
  });

  expect(readConfirmedStateStore().conversationAwareness?.latestReadOutcome).toBe("multiple-devices-connected");
});

test("a write leaves no temporary file behind", () => {
  using support = createSupportDirectory();

  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "rejected", reason: new CliError("unavailable") },
  });

  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});

test("a failed write is logged and never throws", () => {
  using support = createSupportDirectory();
  mkdirSync(join(support.path, "confirmed-state.json"));
  expectConsoleError(
    "Failed to record the last confirmed state",
    expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
  );

  const recordReads = () =>
    recordSettledConfirmedStateReports({
      listeningMode: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
    });

  expect(recordReads).not.toThrow();
  expect(readConfirmedStateStore()).toEqual({ listeningMode: null, conversationAwareness: null });
  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});
