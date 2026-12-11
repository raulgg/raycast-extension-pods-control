import { launchCommand, open, showToast, Toast } from "@raycast/api";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { deferred } from "../../fixtures/deferred";
import { fakeTimers } from "../../fixtures/fake-timers";
import { createSupportDirectory } from "../../fixtures/support-directory";
import type { ConfirmedStateStore } from "@/confirmed-state/read";
import { recordFeatureReads } from "@/confirmed-state/write";
import {
  launchCommandFromAction,
  openBluetoothSettings,
  requestStatusRefreshForWidgetRefresh,
} from "@/widgets/status/launches";

const NOW_EPOCH_MILLISECONDS = 1_765_463_520_000;

function storeWithLatestReadFinishedAt(latestReadFinishedAtEpochMilliseconds: number): ConfirmedStateStore {
  return {
    listeningMode: {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: NOW_EPOCH_MILLISECONDS - 600_000 },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: NOW_EPOCH_MILLISECONDS - 600_000,
    },
    conversationAwareness: {
      lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: latestReadFinishedAtEpochMilliseconds },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds,
    },
  };
}

test.each([
  {
    name: "nothing has been read yet",
    givenStore: (): ConfirmedStateStore => ({ listeningMode: null, conversationAwareness: null }),
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedResult: "finished",
  },
  {
    name: "the latest read finished 10 s ago",
    givenStore: () => storeWithLatestReadFinishedAt(NOW_EPOCH_MILLISECONDS - 10_000),
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedResult: "finished",
  },
  {
    name: "the latest read finished 9.999 s ago",
    givenStore: () => storeWithLatestReadFinishedAt(NOW_EPOCH_MILLISECONDS - 9_999),
    expectedLaunches: [],
    expectedResult: "skipped-after-recent-read",
  },
])("a widget refresh's status refresh request when $name", async ({ givenStore, expectedLaunches, expectedResult }) => {
  // Given
  const store = givenStore();
  vi.mocked(launchCommand).mockResolvedValue();

  // When
  const result = await requestStatusRefreshForWidgetRefresh(store, NOW_EPOCH_MILLISECONDS);

  // Then
  expect(vi.mocked(launchCommand).mock.calls).toEqual(expectedLaunches);
  expect(result).toBe(expectedResult);
});

test.each([
  {
    name: "Refresh Pods Status is turned off",
    error: new Error("No enabled command: raulg/pods-control/pods-status"),
    expectedResult: "refresh-pods-status-turned-off",
  },
  {
    name: "a newer launch stops this one",
    error: new Error("Worker unloaded"),
    expectedResult: "failed",
  },
])("a widget refresh logs a rejected launch when $name", async ({ error, expectedResult }) => {
  // Given
  const store: ConfirmedStateStore = { listeningMode: null, conversationAwareness: null };
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);

  // When
  const result = await requestStatusRefreshForWidgetRefresh(store, NOW_EPOCH_MILLISECONDS);

  // Then
  expect(result).toBe(expectedResult);
});

test.each([
  { action: "cycle-listening-mode", expectedLaunch: { name: "cycle-listening-mode", type: "userInitiated" } },
  {
    action: "toggle-conversation-awareness",
    expectedLaunch: { name: "toggle-conversation-awareness", type: "userInitiated" },
  },
  { action: "refresh-pods-status", expectedLaunch: { name: "pods-status", type: "background" } },
  { action: "manage-cli", expectedLaunch: { name: "manage-cli", type: "userInitiated" } },
] as const)("the $action action launches its command", async ({ action, expectedLaunch }) => {
  // Given
  vi.mocked(launchCommand).mockResolvedValue();

  // When
  await launchCommandFromAction(action);

  // Then
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[expectedLaunch]]);
  expect(showToast).not.toHaveBeenCalled();
});

test("the Refresh Pods Status action launches even when the latest read finished moments ago", async () => {
  // Given
  using support = createSupportDirectory();
  recordFeatureReads({ listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: null } } });
  vi.mocked(launchCommand).mockResolvedValue();

  // When
  await launchCommandFromAction("refresh-pods-status");

  // Then
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
});

test("an action returns after 1 s while the launched command is still running, and only logs a later rejection", async () => {
  // Given
  using timers = fakeTimers();
  const launch = deferred<void>();
  vi.mocked(launchCommand).mockReturnValue(launch.promise);
  const lateError = new Error("Worker unloaded");
  expectConsoleError("Failed to launch Cycle Listening Mode from the Pods Status widget", lateError);
  let hasReturned = false;

  // When
  const action = launchCommandFromAction("cycle-listening-mode").then(() => {
    hasReturned = true;
  });
  await vi.advanceTimersByTimeAsync(999);

  // Then
  expect(hasReturned).toBe(false);

  // When
  await vi.advanceTimersByTimeAsync(1);
  await action;

  // Then
  expect(hasReturned).toBe(true);

  // When
  launch.reject(lateError);
  await vi.advanceTimersByTimeAsync(0);

  // Then
  expect(showToast).not.toHaveBeenCalled();
});

test.each([
  {
    action: "toggle-conversation-awareness",
    error: new Error("No enabled command: raulg/pods-control/toggle-conversation-awareness"),
  },
  { action: "refresh-pods-status", error: new Error("No enabled command: raulg/pods-control/pods-status") },
] as const)("the $action action shows a failure toast when its command is turned off", async ({ action, error }) => {
  // Given
  using timers = fakeTimers();
  vi.mocked(launchCommand).mockRejectedValue(error);

  // When
  await launchCommandFromAction(action);

  // Then
  expect(vi.mocked(showToast).mock.calls).toEqual([[expect.objectContaining({ style: Toast.Style.Failure })]]);
});

test.each([
  {
    action: "cycle-listening-mode",
    expectedLogTag: "Failed to launch Cycle Listening Mode from the Pods Status widget",
  },
  {
    action: "toggle-conversation-awareness",
    expectedLogTag: "Failed to launch Toggle Conversation Awareness from the Pods Status widget",
  },
  { action: "refresh-pods-status", expectedLogTag: "Failed to launch Refresh Pods Status from the Pods Status widget" },
  { action: "manage-cli", expectedLogTag: "Failed to launch Manage CLI from the Pods Status widget" },
] as const)(
  "the $action action shows a failure toast and logs a launch rejected within 1 s for another reason",
  async ({ action, expectedLogTag }) => {
    // Given
    using timers = fakeTimers();
    const error = new Error("Worker unloaded");
    vi.mocked(launchCommand).mockRejectedValue(error);
    expectConsoleError(expectedLogTag, error);

    // When
    await launchCommandFromAction(action);

    // Then
    expect(vi.mocked(showToast).mock.calls).toEqual([[expect.objectContaining({ style: Toast.Style.Failure })]]);
  },
);

test("Open Bluetooth Settings opens the Bluetooth pane of System Settings", async () => {
  // Given
  vi.mocked(open).mockResolvedValue();

  // When
  await openBluetoothSettings();

  // Then
  expect(vi.mocked(open).mock.calls).toEqual([["x-apple.systempreferences:com.apple.BluetoothSettings"]]);
});
