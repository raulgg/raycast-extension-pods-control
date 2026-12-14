import { launchCommand, showToast, Toast } from "@raycast/api";
import { expect, test, vi } from "vitest";
import manifest from "../../../extension/package.json";
import { expectConsoleError } from "../../console";
import { deferred } from "../../fixtures/deferred";
import { createConfirmedDeviceStatus } from "../../fixtures/device-status";
import { fakeTimers } from "../../fixtures/fake-timers";
import { createSupportDirectory } from "../../fixtures/support-directory";
import { recordDeviceStatus } from "@/confirmed-state/write";
import { COMMAND_ACTION_LAUNCHES, launchCommandFromAction } from "@/widgets/status/action-launches";
import { CARD_ACTION_TITLES } from "@/widgets/status/card-actions";

test("widget actions use the titles of the commands they launch", () => {
  const titles = new Map(manifest.commands.map(({ name, title }) => [name, title]));

  for (const [action, launch] of Object.entries(COMMAND_ACTION_LAUNCHES)) {
    expect(CARD_ACTION_TITLES).toHaveProperty(action, titles.get(launch.commandName));
  }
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
  vi.mocked(launchCommand).mockResolvedValue();

  await launchCommandFromAction(action);

  expect(vi.mocked(launchCommand).mock.calls).toEqual([[expectedLaunch]]);
  expect(showToast).not.toHaveBeenCalled();
});

test("the Refresh Pods Status action launches even when the latest read finished moments ago", async () => {
  using support = createSupportDirectory();
  recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "on") });
  vi.mocked(launchCommand).mockResolvedValue();

  await launchCommandFromAction("refresh-pods-status");

  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
});

test("an action returns after 1 s while the launched command is still running, and only logs a later rejection", async () => {
  using timers = fakeTimers();
  const launch = deferred<void>();
  vi.mocked(launchCommand).mockReturnValue(launch.promise);
  const lateError = new Error("Worker unloaded");
  expectConsoleError("Failed to launch Cycle Listening Mode from the Pods Status widget", lateError);
  let hasReturned = false;

  const action = launchCommandFromAction("cycle-listening-mode").then(() => {
    hasReturned = true;
  });
  await vi.advanceTimersByTimeAsync(999);

  expect(hasReturned).toBe(false);

  await vi.advanceTimersByTimeAsync(1);
  await action;

  expect(hasReturned).toBe(true);

  launch.reject(lateError);
  await vi.advanceTimersByTimeAsync(0);

  expect(showToast).not.toHaveBeenCalled();
});

test.each([
  {
    action: "toggle-conversation-awareness",
    error: new Error("No enabled command: raulg/pods-control/toggle-conversation-awareness"),
  },
  { action: "refresh-pods-status", error: new Error("No enabled command: raulg/pods-control/pods-status") },
] as const)("the $action action shows a failure toast when its command is turned off", async ({ action, error }) => {
  using timers = fakeTimers();
  vi.mocked(launchCommand).mockRejectedValue(error);

  await launchCommandFromAction(action);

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
    using timers = fakeTimers();
    const error = new Error("Worker unloaded");
    vi.mocked(launchCommand).mockRejectedValue(error);
    expectConsoleError(expectedLogTag, error);

    await launchCommandFromAction(action);

    expect(vi.mocked(showToast).mock.calls).toEqual([[expect.objectContaining({ style: Toast.Style.Failure })]]);
  },
);
