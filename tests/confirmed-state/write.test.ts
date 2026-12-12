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
  // Given
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "noise-cancellation", deviceName: "AirPods Pro" } },
  });
  vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));
  // When
  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason: new CliError("read-error") } });
  // Then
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
  // Given
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "rejected", reason: new CliError("no-device") },
  });
  // When
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: null } },
  });
  // Then
  expect(readConfirmedStateStore().conversationAwareness).toEqual({
    lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: 1_796_999_520_000 },
    latestReadOutcome: null,
    deviceName: null,
    latestReadFinishedAtEpochMilliseconds: 1_796_999_520_000,
  });
});

test("a read that reports no device name keeps the device name of an earlier read", () => {
  // Given
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: {
      status: "rejected",
      reason: new CliError("unavailable", { result: "error", device: "Beats Fit Pro" }),
    },
  });
  // When
  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason: new CliError("no-device") } });
  // Then
  expect(readConfirmedStateStore().listeningMode).toMatchObject({
    latestReadOutcome: "not-connected",
    deviceName: "Beats Fit Pro",
  });
});

test("a write changes only the features it was given", () => {
  // Given
  using support = createSupportDirectory();
  using timers = fakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:32:00.000Z"));
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
    conversationAwareness: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });
  vi.setSystemTime(new Date("2026-12-11T14:33:00.000Z"));
  // When
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "AirPods Pro" } },
  });
  // Then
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
  // Given
  using support = createSupportDirectory();
  // When
  recordSettledConfirmedStateReports({ listeningMode: { status: "rejected", reason } });
  // Then
  expect(readConfirmedStateStore().listeningMode?.latestReadOutcome).toBe(outcome);
});

test("a write leaves no temporary file behind", () => {
  // Given
  using support = createSupportDirectory();
  // When
  recordSettledConfirmedStateReports({
    listeningMode: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
  });
  recordSettledConfirmedStateReports({
    conversationAwareness: { status: "rejected", reason: new CliError("unavailable") },
  });
  // Then
  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});

test("a failed write is logged and never throws", () => {
  // Given
  using support = createSupportDirectory();
  mkdirSync(join(support.path, "confirmed-state.json"));
  expectConsoleError(
    "Failed to record the last confirmed state",
    expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
  );
  // When
  const recordReads = () =>
    recordSettledConfirmedStateReports({
      listeningMode: { status: "fulfilled", value: { state: "off", deviceName: "AirPods Pro" } },
    });
  // Then
  expect(recordReads).not.toThrow();
  expect(readConfirmedStateStore()).toEqual({ listeningMode: null, conversationAwareness: null });
  expect(readdirSync(support.path)).toEqual(["confirmed-state.json"]);
});
