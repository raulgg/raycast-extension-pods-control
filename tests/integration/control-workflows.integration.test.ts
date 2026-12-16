import { getPreferenceValues, launchCommand, LaunchType, openCommandPreferences } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { createConfirmedDeviceStatus } from "../fixtures/device-status";
import { createFakeCli } from "../fixtures/fake-cli";
import { createSupportDirectory } from "../fixtures/support-directory";
import * as PodsControlCli from "@/cli/client";
import { CliError } from "@/cli/errors";
import { readStatusRecord } from "@/confirmed-state/read";
import { saveDeviceStatusRead } from "@/confirmed-state/write";
import { runToggleConversationAwarenessCommand } from "@/controls/conversation-awareness";
import { runCycleListeningModeCommand, runSetListeningModeCommand } from "@/controls/listening-mode";
import { ToastManager } from "@/feedback/toast-manager";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleOperation } from "@/subtitles/coordination";
import { refreshConversationAwarenessSubtitle, refreshListeningModeSubtitle } from "@/subtitles/feature-subtitles";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

vi.mock("@/cli/client", async (importOriginal) => ({
  ...(await importOriginal<typeof PodsControlCli>()),
  cycleListeningMode: vi.fn(),
  getConversationAwareness: vi.fn(),
  getDeviceStatus: vi.fn(),
  setConversationAwareness: vi.fn(),
  setListeningMode: vi.fn(),
}));

vi.mock("@/subtitles/coordination", () => ({
  publishCommandSubtitle: vi.fn(),
  resetCommandSubtitle: vi.fn(),
  withSubtitleOperation: vi.fn(async (_channel, operation) => operation("test-revision")),
}));

vi.mock("@/feedback/toast-manager", () => ({
  ToastManager: vi.fn(),
}));

const mockGetPreferenceValues = vi.mocked(getPreferenceValues);

const mockOpenCommandPreferences = vi.mocked(openCommandPreferences);

const mockPublishCommandSubtitle = vi.mocked(publishCommandSubtitle);

const mockResetCommandSubtitle = vi.mocked(resetCommandSubtitle);

const mockToastManager = vi.mocked(ToastManager);

const defaultCyclePreferences: Preferences.CycleListeningMode = {
  cycleOff: false,
  cycleTransparency: true,
  cycleAdaptive: true,
  cycleAnc: true,
};

function stubControlWorkflow() {
  const toast = {
    setToLoading: vi.fn(async () => undefined),
    setToSuccess: vi.fn(async () => undefined),
    setToFailure: vi.fn(async () => undefined),
  };
  mockToastManager.mockImplementation(function (this: unknown) {
    Object.assign(this as object, toast);
    return this as ToastManager;
  });
  mockGetPreferenceValues.mockReturnValue({ ...defaultCyclePreferences } as never);
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "transparency", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue(createConfirmedDeviceStatus("transparency", "off"));
  vi.mocked(PodsControlCli.cycleListeningMode).mockResolvedValue({ state: "transparency", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "off", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.setConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  return toast;
}

function enabledListeningModes(): string[] {
  expect(PodsControlCli.cycleListeningMode).toHaveBeenCalledOnce();
  const modes = vi.mocked(PodsControlCli.cycleListeningMode).mock.calls[0][0] ?? [];
  return [...modes].sort();
}

test.each([
  ["set", () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true })],
  ["fallback set", () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: false })],
  ["cycle", runCycleListeningModeCommand],
  ["toggle", runToggleConversationAwarenessCommand],
] as const)("requests a status refresh after %s releases its lock", async (_name, run) => {
  const toast = stubControlWorkflow();
  let locked = false;
  vi.mocked(withSubtitleOperation).mockImplementationOnce(async (_channel, operation) => {
    locked = true;
    try {
      return await operation("test-revision");
    } finally {
      locked = false;
    }
  });
  vi.mocked(launchCommand).mockImplementationOnce(async () => {
    expect(locked).toBe(false);
    expect(toast.setToSuccess).toHaveBeenCalledOnce();
  });

  await run();

  expect(launchCommand).toHaveBeenCalledExactlyOnceWith({
    name: "pods-status",
    type: LaunchType.Background,
  });
});

test("requests reconciliation after a failed control attempt", async () => {
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockRejectedValueOnce(new CliError("no-device"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(toast.setToFailure).toHaveBeenCalledOnce();
  expect(launchCommand).toHaveBeenCalledOnce();
});

test("preserves control success when the status command is disabled", async () => {
  const toast = stubControlWorkflow();
  const error = new Error("command disabled");
  expectConsoleError("Failed to launch Refresh Pods Status after control action", error);
  vi.mocked(launchCommand).mockRejectedValueOnce(error);

  const result = runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  await expect(result).resolves.toBeUndefined();
  expect(toast.setToSuccess).toHaveBeenCalledOnce();
  expect(toast.setToFailure).not.toHaveBeenCalled();
});

test("does not launch a refresh when the control lock cannot be acquired", async () => {
  stubControlWorkflow();
  vi.mocked(withSubtitleOperation).mockRejectedValueOnce(new Error("lock unavailable"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(PodsControlCli.setListeningMode).not.toHaveBeenCalled();
  expect(launchCommand).not.toHaveBeenCalled();
});

test("does not launch another refresh from subtitle-only background reads", async () => {
  stubControlWorkflow();

  await refreshListeningModeSubtitle();
  await refreshConversationAwarenessSubtitle();

  expect(launchCommand).not.toHaveBeenCalled();
});

test("publishes the current listening mode without changing it or showing feedback", async () => {
  stubControlWorkflow();
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue(createConfirmedDeviceStatus("noise-cancellation", "off"));

  await refreshListeningModeSubtitle();

  expect(PodsControlCli.getDeviceStatus).toHaveBeenCalledOnce();
  expect(mockPublishCommandSubtitle).toHaveBeenCalledWith("Noise Cancellation ●", {
    channel: "listening-mode",
    revision: "test-revision",
  });
  expect(PodsControlCli.cycleListeningMode).not.toHaveBeenCalled();
  expect(PodsControlCli.setListeningMode).not.toHaveBeenCalled();
  expect(mockToastManager).not.toHaveBeenCalled();
});

test("resets the subtitle when the listening mode cannot be read", async () => {
  stubControlWorkflow();
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new CliError("no-device"));

  const result = refreshListeningModeSubtitle();

  await expect(result).resolves.toBeUndefined();
  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
  expect(mockToastManager).not.toHaveBeenCalled();
});

test("publishes the current Conversation Awareness state without changing it or showing feedback", async () => {
  stubControlWorkflow();

  await refreshConversationAwarenessSubtitle();

  expect(PodsControlCli.getDeviceStatus).toHaveBeenCalledOnce();
  expect(mockPublishCommandSubtitle).toHaveBeenCalledWith("Off ○̸", {
    channel: "conversation-awareness",
    revision: "test-revision",
  });
  expect(PodsControlCli.setConversationAwareness).not.toHaveBeenCalled();
  expect(mockToastManager).not.toHaveBeenCalled();
});

test("resets the subtitle when Conversation Awareness cannot be read", async () => {
  stubControlWorkflow();
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue({
    ...createConfirmedDeviceStatus("transparency", "off"),
    conversationAwareness: { outcome: "not-supported" },
  });

  const result = refreshConversationAwarenessSubtitle();

  await expect(result).resolves.toBeUndefined();
  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
  expect(mockToastManager).not.toHaveBeenCalled();
});

test("publishes the confirmed mode after setting it", async () => {
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });

  await runSetListeningModeCommand("noise-cancellation", { shouldUpdateCycleSubtitle: true });

  expect(PodsControlCli.setListeningMode).toHaveBeenCalledWith("noise-cancellation");
  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Noise Cancellation ●", {
    channel: "listening-mode",
    revision: "test-revision",
  });
  expect(vi.mocked(PodsControlCli.setListeningMode).mock.invocationCallOrder[0]).toBeLessThan(
    mockPublishCommandSubtitle.mock.invocationCallOrder[0],
  );
  expect(toast.setToSuccess).toHaveBeenCalledWith({ titleOverride: "Set to Noise Cancellation ●" });
});

test("does not update the fixed command subtitle in the disabled-Cycle fallback", async () => {
  const toast = stubControlWorkflow();

  await runSetListeningModeCommand("transparency", { shouldUpdateCycleSubtitle: false });

  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(toast.setToSuccess).toHaveBeenCalledWith({ titleOverride: "Set to Transparency ○" });
});

test("publishes a confirmed remaining state from a failed change", async () => {
  const toast = stubControlWorkflow();
  const error = new CliError("no-op", {
    result: "error",
    device: "My AirPods Pro",
    listeningMode: "transparency",
  });
  vi.mocked(PodsControlCli.setListeningMode).mockRejectedValue(error);

  await runSetListeningModeCommand("noise-cancellation", { shouldUpdateCycleSubtitle: true });

  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Transparency ○", {
    channel: "listening-mode",
    revision: "test-revision",
  });
  expect(toast.setToFailure).toHaveBeenCalledWith({
    error,
    copyText: "macOS did not confirm the change.",
  });
  expect(toast.setToSuccess).not.toHaveBeenCalled();
});

test("gives Off its own failure title", async () => {
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockRejectedValue(new CliError("no-op"));

  await runSetListeningModeCommand("off", { shouldUpdateCycleSubtitle: true });

  expect(toast.setToFailure).toHaveBeenCalledWith({ titleOverride: "Off was not set", error: expect.any(Error) });
  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
});

test("resets the subtitle after an unexpected failure", async () => {
  stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockRejectedValue(new Error("unexpected"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
});

test("publishes the confirmed mode after cycling", async () => {
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.cycleListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });

  await runCycleListeningModeCommand();

  expect(enabledListeningModes()).toEqual(["adaptive", "noise-cancellation", "transparency"]);
  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Adaptive ◑", {
    channel: "listening-mode",
    revision: "test-revision",
  });
  expect(vi.mocked(PodsControlCli.cycleListeningMode).mock.invocationCallOrder[0]).toBeLessThan(
    mockPublishCommandSubtitle.mock.invocationCallOrder[0],
  );
  expect(toast.setToSuccess).toHaveBeenCalledWith({
    titleOverride: "Set to Adaptive ◑",
  });
});

test.each([
  ["zero", { cycleOff: false, cycleTransparency: false, cycleAdaptive: false, cycleAnc: false }],
  ["one", { cycleOff: false, cycleTransparency: true, cycleAdaptive: false, cycleAnc: false }],
] as const)("rejects %s enabled listening modes before reading or writing", async (_count, preferences) => {
  const toast = stubControlWorkflow();
  mockGetPreferenceValues.mockReturnValue(preferences as never);

  await runCycleListeningModeCommand();

  expect(PodsControlCli.getDeviceStatus).not.toHaveBeenCalled();
  expect(PodsControlCli.cycleListeningMode).not.toHaveBeenCalled();
  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).not.toHaveBeenCalled();
  expect(toast.setToFailure).toHaveBeenCalledWith({
    error: expect.any(Error),
    action: {
      title: "Open Command Preferences",
      onAction: mockOpenCommandPreferences,
    },
  });
  expect(toast.setToSuccess).not.toHaveBeenCalled();
});

test("passes the enabled listening modes to the CLI", async () => {
  stubControlWorkflow();
  mockGetPreferenceValues.mockReturnValue({
    cycleOff: false,
    cycleTransparency: true,
    cycleAdaptive: false,
    cycleAnc: true,
  } as never);
  vi.mocked(PodsControlCli.cycleListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });

  await runCycleListeningModeCommand();

  expect(enabledListeningModes()).toEqual(["noise-cancellation", "transparency"]);
  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Noise Cancellation ●", {
    channel: "listening-mode",
    revision: "test-revision",
  });
});

test("publishes the confirmed state and offers command preferences when cycling is unsupported", async () => {
  const toast = stubControlWorkflow();
  const error = new CliError("unsupported", {
    result: "error",
    device: "My AirPods Pro",
    listeningMode: "noise-cancellation",
  });
  vi.mocked(PodsControlCli.cycleListeningMode).mockRejectedValue(error);

  await runCycleListeningModeCommand();

  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Noise Cancellation ●", {
    channel: "listening-mode",
    revision: "test-revision",
  });
  expect(toast.setToFailure).toHaveBeenCalledWith({
    error: expect.any(Error),
    action: {
      title: "Open Command Preferences",
      onAction: mockOpenCommandPreferences,
    },
  });
});

test("shows the general failure when cycling with Off enabled fails without a confirmed mode", async () => {
  const toast = stubControlWorkflow();
  mockGetPreferenceValues.mockReturnValue({
    cycleOff: true,
    cycleTransparency: true,
    cycleAdaptive: false,
    cycleAnc: true,
  } as never);
  const error = new CliError("no-op");
  vi.mocked(PodsControlCli.cycleListeningMode).mockRejectedValue(error);

  await runCycleListeningModeCommand();

  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
  expect(toast.setToFailure).toHaveBeenCalledExactlyOnceWith({
    error,
    copyText: "macOS did not confirm the change.",
  });
});

test("publishes the confirmed state after toggling", async () => {
  const toast = stubControlWorkflow();

  await runToggleConversationAwarenessCommand();

  expect(PodsControlCli.setConversationAwareness).toHaveBeenCalledWith("on");
  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("On ●", {
    channel: "conversation-awareness",
    revision: "test-revision",
  });
  expect(vi.mocked(PodsControlCli.setConversationAwareness).mock.invocationCallOrder[0]).toBeLessThan(
    mockPublishCommandSubtitle.mock.invocationCallOrder[0],
  );
  expect(toast.setToSuccess).toHaveBeenCalledWith({ titleOverride: "Conversation Awareness On ●" });
});

test("publishes the confirmed state from a failed toggle", async () => {
  const toast = stubControlWorkflow();
  const error = new CliError("no-op", {
    result: "error",
    device: "My AirPods Pro",
    conversationAwareness: "off",
  });
  vi.mocked(PodsControlCli.setConversationAwareness).mockRejectedValue(error);

  await runToggleConversationAwarenessCommand();

  expect(mockPublishCommandSubtitle).toHaveBeenCalledExactlyOnceWith("Off ○̸", {
    channel: "conversation-awareness",
    revision: "test-revision",
  });
  expect(toast.setToFailure).toHaveBeenCalledWith({
    error,
    copyText: "macOS did not confirm the change.",
  });
});

test("preserves unsupported-device feedback", async () => {
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));

  await runToggleConversationAwarenessCommand();

  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
  expect(toast.setToFailure).toHaveBeenCalledWith({
    titleOverride: "Conversation Awareness not supported",
    error: expect.any(Error),
  });
});

test("resets the subtitle when a toggle fails without a confirmed state", async () => {
  stubControlWorkflow();
  vi.mocked(PodsControlCli.setConversationAwareness).mockRejectedValue(new CliError("no-op"));

  await runToggleConversationAwarenessCommand();

  expect(mockPublishCommandSubtitle).not.toHaveBeenCalled();
  expect(mockResetCommandSubtitle).toHaveBeenCalledOnce();
});

function createCardFromStatusRecord({ isRefreshPodsStatusTurnedOff }: { isRefreshPodsStatusTurnedOff: boolean }) {
  return mapConfirmedStateToCard({
    statusRecord: readStatusRecord(),
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff,
    isCliInstalled: true,
    nowEpochMilliseconds: Date.now(),
  });
}

const CHANGES = [
  {
    name: "set",
    run: () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true }),
    stub: () =>
      vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" }),
    feedback: "success toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "fallback set",
    run: () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: false }),
    stub: () =>
      vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" }),
    feedback: "success toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "cycle",
    run: runCycleListeningModeCommand,
    stub: () =>
      vi.mocked(PodsControlCli.cycleListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" }),
    feedback: "success toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "a set that leaves another mode confirmed",
    run: () => runSetListeningModeCommand("noise-cancellation", { shouldUpdateCycleSubtitle: true }),
    stub: () =>
      vi
        .mocked(PodsControlCli.setListeningMode)
        .mockRejectedValue(
          new CliError("no-op", { result: "error", device: "AirPods Pro", listeningMode: "adaptive" }),
        ),
    feedback: "failure toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "a fallback set that leaves another mode confirmed",
    run: () => runSetListeningModeCommand("noise-cancellation", { shouldUpdateCycleSubtitle: false }),
    stub: () =>
      vi
        .mocked(PodsControlCli.setListeningMode)
        .mockRejectedValue(
          new CliError("no-op", { result: "error", device: "AirPods Pro", listeningMode: "adaptive" }),
        ),
    feedback: "failure toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "a cycle that fails with a confirmed mode",
    run: runCycleListeningModeCommand,
    stub: () =>
      vi
        .mocked(PodsControlCli.cycleListeningMode)
        .mockRejectedValue(
          new CliError("unsupported", { result: "error", device: "AirPods Pro", listeningMode: "adaptive" }),
        ),
    feedback: "failure toast",
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "toggle",
    run: runToggleConversationAwarenessCommand,
    stub: () =>
      vi.mocked(PodsControlCli.setConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" }),
    feedback: "success toast",
    expected: { listeningMode: "transparency", conversationAwareness: "on" },
  },
  {
    name: "a toggle that fails with a confirmed state",
    run: runToggleConversationAwarenessCommand,
    stub: () =>
      vi
        .mocked(PodsControlCli.setConversationAwareness)
        .mockRejectedValue(
          new CliError("no-op", { result: "error", device: "AirPods Pro", conversationAwareness: "on" }),
        ),
    feedback: "failure toast",
    expected: { listeningMode: "transparency", conversationAwareness: "on" },
  },
];

test.each(CHANGES)(
  "$name shows its toast, saves the status record under the operation lock, then requests a status refresh",
  async ({ run, stub, feedback }) => {
    using supportDirectory = createSupportDirectory();
    const toast = stubControlWorkflow();
    stub();
    const steps: string[] = [];
    toast.setToSuccess.mockImplementation(async () => void steps.push("success toast"));
    toast.setToFailure.mockImplementation(async () => void steps.push("failure toast"));
    vi.mocked(PodsControlCli.getDeviceStatus).mockImplementation(async () => {
      steps.push("status");
      return createConfirmedDeviceStatus("transparency", "off");
    });
    vi.mocked(withSubtitleOperation).mockImplementationOnce(async (_channel, operation) => {
      const result = await operation("test-revision");
      steps.push(readStatusRecord() === null ? "released without a record" : "released with a record");
      return result;
    });
    vi.mocked(launchCommand).mockImplementationOnce(async () => void steps.push("refresh"));

    await run();

    expect(steps).toEqual([feedback, "status", "released with a record", "refresh"]);
  },
);

test.each(CHANGES)(
  "$name saves its own confirmed state with the other feature when status still returns the old state",
  async ({ run, stub, expected }) => {
    using supportDirectory = createSupportDirectory();
    stubControlWorkflow();
    stub();

    await run();

    expect(readStatusRecord()).toMatchObject({
      deviceName: "AirPods Pro",
      connectionOutcome: null,
      listeningMode: { lastConfirmed: { state: expected.listeningMode }, latestReadOutcome: "confirmed" },
      conversationAwareness: {
        lastConfirmed: { state: expected.conversationAwareness },
        latestReadOutcome: "confirmed",
      },
    });
  },
);

test.each([
  {
    name: "a listening mode change",
    run: () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true }),
    expected: { listeningMode: "adaptive", conversationAwareness: "off" },
  },
  {
    name: "a Conversation Awareness change",
    run: runToggleConversationAwarenessCommand,
    expected: { listeningMode: "transparency", conversationAwareness: "on" },
  },
])("$name keeps the other feature of the same device when the status read fails", async ({ run, expected }) => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new CliError("read-error"));

  await run();

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: expected.listeningMode } },
    conversationAwareness: { lastConfirmed: { state: expected.conversationAwareness } },
  });
});

test("saves a change that names no device on the device the status read names", async () => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: null });

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" } },
    conversationAwareness: { lastConfirmed: { state: "off" } },
  });
});

test("saves a change that names no device on the previously saved device when the status read fails", async () => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: null });
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new CliError("read-error"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" } },
    conversationAwareness: { lastConfirmed: { state: "off" } },
  });
});

test.each([
  { name: "fails", reason: new CliError("read-error") },
  { name: "finds no device", reason: new CliError("no-device") },
  { name: "finds several devices and none to choose", reason: new CliError("ambiguous-device") },
  { name: "returns unavailable", reason: new CliError("unavailable") },
])("shows a change and the other feature's last confirmed state when the status read $name", async ({ reason }) => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(reason);

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(createCardFromStatusRecord({ isRefreshPodsStatusTurnedOff: false })).toMatchObject({
    kind: "rows",
    deviceRow: { text: "AirPods Pro" },
    featureRows: [
      { text: "Adaptive ◑", clockTooltip: null },
      { text: "Off ○̸", clockTooltip: expect.any(String) },
    ],
  });
});

test("shows a change on another device and no value for the other feature when the status read fails", async () => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "Beats Fit Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new CliError("read-error"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(createCardFromStatusRecord({ isRefreshPodsStatusTurnedOff: false })).toMatchObject({
    kind: "rows",
    deviceRow: { text: "Beats Fit Pro" },
    featureRows: [{ text: "Adaptive ◑" }, { text: "—" }],
  });
});

test("a failed status read after a change still reports the change as successful", async () => {
  using supportDirectory = createSupportDirectory();
  const toast = stubControlWorkflow();
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new Error("timeout"));

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(toast.setToSuccess).toHaveBeenCalledOnce();
  expect(toast.setToFailure).not.toHaveBeenCalled();
  expect(launchCommand).toHaveBeenCalledOnce();
});

test.each([
  { name: "turned on", isRefreshPodsStatusTurnedOff: false },
  { name: "turned off", isRefreshPodsStatusTurnedOff: true },
])(
  "shows both features after a change on a newly connected device with Refresh Pods Status $name",
  async ({ isRefreshPodsStatusTurnedOff }) => {
    using supportDirectory = createSupportDirectory();
    stubControlWorkflow();
    await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
    vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "Beats Fit Pro" });
    vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue(
      createConfirmedDeviceStatus("adaptive", "on", "Beats Fit Pro"),
    );

    await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

    expect(createCardFromStatusRecord({ isRefreshPodsStatusTurnedOff })).toMatchObject({
      kind: "rows",
      deviceRow: { text: "Beats Fit Pro" },
      featureRows: [
        { text: "Adaptive ◑", clockTooltip: null },
        { text: "On ●", clockTooltip: null },
      ],
    });
  },
);

test("saves a change on its own device when a status read that names another device read neither feature", async () => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  await saveDeviceStatusRead(Promise.resolve(createConfirmedDeviceStatus("transparency", "off")));
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue({
    deviceName: "Beats Fit Pro",
    isConfirmedAudioOutput: false,
    listeningMode: { outcome: "read-failed" },
    conversationAwareness: { outcome: "read-failed" },
  });

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "read-failed" },
  });
});

test("saves the status read as it is when it names another device than the change", async () => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue(
    createConfirmedDeviceStatus("transparency", "on", "Beats Fit Pro"),
  );

  await runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true });

  expect(readStatusRecord()).toMatchObject({
    deviceName: "Beats Fit Pro",
    listeningMode: { lastConfirmed: { state: "transparency" } },
    conversationAwareness: { lastConfirmed: { state: "on" } },
  });
});

test.each([
  {
    name: "Set to Adaptive fails as unsupported",
    run: () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: true }),
    stub: () => vi.mocked(PodsControlCli.setListeningMode).mockRejectedValue(new CliError("unsupported")),
  },
  {
    name: "a fallback set fails without a confirmed mode",
    run: () => runSetListeningModeCommand("adaptive", { shouldUpdateCycleSubtitle: false }),
    stub: () => vi.mocked(PodsControlCli.setListeningMode).mockRejectedValue(new CliError("unsupported")),
  },
  {
    name: "a cycle fails without a confirmed mode",
    run: runCycleListeningModeCommand,
    stub: () => vi.mocked(PodsControlCli.cycleListeningMode).mockRejectedValue(new CliError("no-op")),
  },
  {
    name: "a toggle fails without a confirmed state",
    run: runToggleConversationAwarenessCommand,
    stub: () => vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported")),
  },
])("records nothing when $name", async ({ run, stub }) => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  stub();

  await run();

  expect(readStatusRecord()).toBeNull();
});

test.each([
  { name: "Cycle Listening Mode", refresh: refreshListeningModeSubtitle },
  { name: "Toggle Conversation Awareness", refresh: refreshConversationAwarenessSubtitle },
])("a $name subtitle refresh saves the whole status record", async ({ refresh }) => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();

  await refresh();

  expect(PodsControlCli.getDeviceStatus).toHaveBeenCalledOnce();
  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    listeningMode: { lastConfirmed: { state: "transparency" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: { state: "off" }, latestReadOutcome: "confirmed" },
  });
});

test.each([
  { name: "Cycle Listening Mode", refresh: refreshListeningModeSubtitle },
  { name: "Toggle Conversation Awareness", refresh: refreshConversationAwarenessSubtitle },
])("a $name subtitle refresh saves Not connected", async ({ refresh }) => {
  using supportDirectory = createSupportDirectory();
  stubControlWorkflow();
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(new CliError("no-device"));

  await refresh();

  expect(readStatusRecord()?.connectionOutcome).toBe("not-connected");
});

test("saves the change and the status read of a control command run against the CLI", async () => {
  using supportDirectory = createSupportDirectory();
  await using cli = await createFakeCli(
    `case "$1" in
listening-mode) printf '%s' '{"device":"AirPods Pro","listeningMode":"adaptive","result":"ok"}' ;;
status) printf '%s' '{"devices":[{"conversationAwareness":null,"device":"AirPods Pro","isSelectedAudioInput":false,"isSelectedAudioOutput":false,"listeningMode":"adaptive"}],"result":"ok"}' ;;
*) exit 2 ;;
esac`,
  );
  stubControlWorkflow();
  mockGetPreferenceValues.mockReturnValue({ ...defaultCyclePreferences, cliPath: cli.path } as never);
  const actualClient = await vi.importActual<typeof PodsControlCli>("@/cli/client");
  vi.mocked(PodsControlCli.cycleListeningMode).mockImplementation(actualClient.cycleListeningMode);
  vi.mocked(PodsControlCli.getDeviceStatus).mockImplementation(actualClient.getDeviceStatus);

  await runCycleListeningModeCommand();

  expect(readStatusRecord()).toMatchObject({
    deviceName: "AirPods Pro",
    listeningMode: { lastConfirmed: { state: "adaptive" }, latestReadOutcome: "confirmed" },
    conversationAwareness: { lastConfirmed: null, latestReadOutcome: "unavailable" },
  });
});
