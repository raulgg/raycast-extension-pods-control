import { launchCommand, open, showToast, Toast } from "@raycast/api";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { deferred } from "../../fixtures/deferred";
import { fakeTimers } from "../../fixtures/fake-timers";
import { createSupportDirectory } from "../../fixtures/support-directory";
import { recordFeatureReads } from "@/confirmed-state/write";
import { launchCommandFromAction, openBluetoothSettings } from "@/widgets/status/action-launches";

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
