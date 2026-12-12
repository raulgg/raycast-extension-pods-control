import { mkdirSync } from "fs";
import { join } from "path";
import { Clipboard, launchCommand, LaunchType, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { createSupportDirectory } from "../fixtures/support-directory";
import type { ConfirmedStateStore } from "@/confirmed-state/format";
import * as PodsControlCli from "@/cli/client";
import { CliError } from "@/cli/errors";
import { readConfirmedStateStore } from "@/confirmed-state/read";
import { refreshStatus, resetStatusSubtitles, runStatusRefresh } from "@/status/refresh";
import * as Coordination from "@/subtitles/coordination";

vi.mock("@/cli/client", () => ({
  getConversationAwareness: vi.fn(),
  getListeningMode: vi.fn(),
}));

vi.mock("@/subtitles/coordination", async (importOriginal) => {
  const actual = await importOriginal<typeof Coordination>();
  return { ...actual, withSubtitleSnapshotOperation: vi.fn(actual.withSubtitleSnapshotOperation) };
});

const mockLaunchCommand = vi.mocked(launchCommand);

const mockShowToast = vi.mocked(showToast);

const mockUpdateCommandMetadata = vi.mocked(updateCommandMetadata);

function makeToast(): Toast {
  return {
    style: Toast.Style.Animated,
    title: "Reading status...",
    message: undefined,
    primaryAction: undefined,
    secondaryAction: undefined,
    hide: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
    id: "status-refresh",
    options: {},
    callbacks: {},
  } as unknown as Toast;
}

// These workflows use macOS lockf and must retain real OS locking.

test.skipIf(process.platform !== "darwin")(
  "reads each status once and dispatches validated subtitle-only contexts",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    // When
    const result = await refreshStatus();
    // Then
    expect(result).toEqual({
      listeningMode: { status: "fulfilled", value: "noise-cancellation" },
      conversationAwareness: { status: "fulfilled", value: "on" },
      subtitleDispatch: {
        listeningMode: { status: "fulfilled", value: undefined },
        conversationAwareness: { status: "fulfilled", value: undefined },
      },
    });
    expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce();
    expect(PodsControlCli.getConversationAwareness).toHaveBeenCalledOnce();
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({
      subtitle: "Noise Cancellation ● · CA ●",
    });
    const listeningRevision = mockLaunchCommand.mock.calls.find(
      ([options]) => options.name === "cycle-listening-mode",
    )?.[0].context?.revision;
    const conversationRevision = mockLaunchCommand.mock.calls.find(
      ([options]) => options.name === "toggle-conversation-awareness",
    )?.[0].context?.revision;
    expect(listeningRevision).toBe(conversationRevision);
    expect(mockLaunchCommand).toHaveBeenCalledWith({
      name: "cycle-listening-mode",
      type: LaunchType.Background,
      context: {
        operation: "refresh-listening-mode-subtitle",
        mode: "noise-cancellation",
        revision: expect.any(String),
      },
    });
    expect(mockLaunchCommand).toHaveBeenCalledWith({
      name: "toggle-conversation-awareness",
      type: LaunchType.Background,
      context: {
        operation: "refresh-conversation-awareness-subtitle",
        state: "on",
        revision: expect.any(String),
      },
    });
  },
);

test.skipIf(process.platform !== "darwin").each([
  { name: "listening mode", listeningFails: true, conversationFails: false },
  { name: "Conversation Awareness", listeningFails: false, conversationFails: true },
  { name: "both features", listeningFails: true, conversationFails: true },
])("retains successful reads when subtitle dispatch fails for $name", async ({ listeningFails, conversationFails }) => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  const listeningError = new Error("Cycle Listening Mode is disabled");
  const conversationError = new Error("Conversation Awareness is disabled");
  mockLaunchCommand.mockImplementation(async ({ name }) => {
    if (name === "cycle-listening-mode" && listeningFails) throw listeningError;
    if (name === "toggle-conversation-awareness" && conversationFails) throw conversationError;
  });
  // When
  const result = await refreshStatus();
  // Then
  expect(result.listeningMode).toEqual({ status: "fulfilled", value: "noise-cancellation" });
  expect(result.conversationAwareness).toEqual({ status: "fulfilled", value: "on" });
  expect(result.subtitleDispatch).toEqual({
    listeningMode: listeningFails
      ? { status: "rejected", reason: listeningError }
      : { status: "fulfilled", value: undefined },
    conversationAwareness: conversationFails
      ? { status: "rejected", reason: conversationError }
      : { status: "fulfilled", value: undefined },
  });
});

test.skipIf(process.platform !== "darwin")(
  "publishes the confirmed partial status and resets only the unread feature",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Noise Cancellation ●" });
    expect(mockLaunchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ operation: "refresh-listening-mode-subtitle", mode: "noise-cancellation" }),
      }),
    );
    expect(mockLaunchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ operation: "refresh-conversation-awareness-subtitle", state: null }),
      }),
    );
  },
);

test.skipIf(process.platform !== "darwin").each([
  ["no-device", "Not connected"],
  ["unavailable", "Pods Control"],
] as const)("publishes the appropriate subtitle for %s", async (code, subtitle) => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  const error = new CliError(code);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(error);
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(error);
  // When
  await refreshStatus();
  // Then
  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle });
});

test.skipIf(process.platform !== "darwin")(
  "updates the subtitle when the device disconnects and reconnects",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode)
      .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
      .mockRejectedValueOnce(new CliError("no-device"))
      .mockResolvedValueOnce({ state: "transparency", deviceName: "AirPods Pro" });
    vi.mocked(PodsControlCli.getConversationAwareness)
      .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
      .mockRejectedValueOnce(new CliError("no-device"))
      .mockResolvedValueOnce({ state: "off", deviceName: "AirPods Pro" });
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Noise Cancellation ● · CA ●" });
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Not connected" });
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata.mock.calls).toEqual([
      [{ subtitle: "Noise Cancellation ● · CA ●" }],
      [{ subtitle: "Not connected" }],
      [{ subtitle: "Transparency ○ · CA ○̸" }],
    ]);
  },
);

test.skipIf(process.platform !== "darwin")(
  "keeps a confirmed reading when the other read reports Not connected",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ●" });
  },
);

test.skipIf(process.platform !== "darwin")("reports Not connected when the other read fails transiently", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new Error("timeout"));
  // When
  await runStatusRefresh({ showFeedback: true });
  // Then
  expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Not connected" });
  expect(toast.style).toBe(Toast.Style.Success);
  expect(toast.title).toBe("Not connected");
  expect(toast.message).toBe("Connect your AirPods or Beats to your Mac and try again.");
  expect(toast.primaryAction).toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("stays silent when a background refresh finds Not connected", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
  // When
  await runStatusRefresh({ showFeedback: false });
  // Then
  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Not connected" });
});

test.skipIf(process.platform !== "darwin")(
  "preserves a previously published subtitle after a transient total read failure",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode)
      .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
      .mockRejectedValue(new Error("timeout"));
    vi.mocked(PodsControlCli.getConversationAwareness)
      .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
      .mockRejectedValue(new Error("timeout"));
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ● · CA ●" });
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ● · CA ●" });
  },
);

test.skipIf(process.platform !== "darwin")(
  "dispatches neutral subtitles without querying the CLI during setup fallback",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    // When
    await resetStatusSubtitles();
    // Then
    expect(PodsControlCli.getListeningMode).not.toHaveBeenCalled();
    expect(PodsControlCli.getConversationAwareness).not.toHaveBeenCalled();
    expect(mockLaunchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ operation: "refresh-listening-mode-subtitle", mode: null }),
      }),
    );
    expect(mockLaunchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ operation: "refresh-conversation-awareness-subtitle", state: null }),
      }),
    );
  },
);

test.skipIf(process.platform !== "darwin")("logs rejected subtitle launches during setup fallback", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  const error = new Error("Cycle Listening Mode is disabled");
  expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", error);
  mockLaunchCommand.mockRejectedValueOnce(error);
  // When
  const result = resetStatusSubtitles();
  // Then
  await expect(result).resolves.toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("stays silent on a scheduled refresh", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  // When
  await runStatusRefresh({ showFeedback: false });
  // Then
  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockLaunchCommand).toHaveBeenCalledTimes(2);
});

test.skipIf(process.platform !== "darwin")(
  "logs each rejected subtitle launch while staying silent in the background",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    const listeningError = new Error("Cycle Listening Mode is disabled");
    const conversationError = new Error("Conversation Awareness is disabled");
    expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", listeningError);
    expectConsoleError("Failed to dispatch Toggle Conversation Awareness subtitle refresh", conversationError);
    mockLaunchCommand.mockRejectedValueOnce(listeningError).mockRejectedValueOnce(conversationError);
    // When
    await runStatusRefresh({ showFeedback: false });
    // Then
    expect(mockShowToast).not.toHaveBeenCalled();
  },
);

test.skipIf(process.platform !== "darwin")(
  "keeps Raycast open and reports both confirmed states in a success toast",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(mockShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Animated,
      title: "Reading status...",
    });
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.message).toBe("Listening Mode: Noise Cancellation ● · Conversation Awareness: On ●");
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a subtitle launch failure while retaining both confirmed states",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    const toast = makeToast();
    const error = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(error);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.message).toBe(
      "Listening Mode: Noise Cancellation ● · Conversation Awareness: On ● · Listening Mode subtitle: Cycle Listening Mode is disabled",
    );
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
    // When
    await toast.primaryAction?.onAction(toast);
    // Then
    expect(Clipboard.copy).toHaveBeenCalledWith(toast.message);
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a subtitle launch failure when Conversation Awareness is unsupported",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    const toast = makeToast();
    const launchError = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(launchError);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Could not refresh subtitles");
    expect(toast.message).toBe(
      "Listening Mode: Noise Cancellation ● · Listening Mode subtitle: Cycle Listening Mode is disabled",
    );
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports the confirmed listening mode when Conversation Awareness is unsupported",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.title).toBe("Status read");
    expect(toast.message).toBe("Listening Mode: Noise Cancellation ●");
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.secondaryAction).toBeUndefined();
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports the confirmed listening mode when the other read finds Not connected",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Noise Cancellation ●" });
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.title).toBe("Status read");
    expect(toast.message).toBe("Listening Mode: Noise Cancellation ●");
    expect(toast.primaryAction).toBeUndefined();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a partial status when the listening mode is unavailable",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("unavailable"));
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "CA ●" });
    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Status partially read");
    expect(toast.message).toBe(
      "Conversation Awareness: On ● · Listening Mode: This feature is unavailable on your AirPods or Beats right now.",
    );
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a partial status when Conversation Awareness cannot be read",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("read-error"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Status partially read");
    expect(toast.message).toContain("Listening Mode: Noise Cancellation ●");
    expect(toast.message).toContain("Conversation Awareness:");
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports an unavailable read when the other feature is unsupported",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("unavailable"));
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Pods Control" });
    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Failed to read status");
    expect(toast.message).toContain("Listening Mode:");
    expect(toast.message).not.toContain("This feature is not supported by the connected device.");
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports Not connected as a normal status without error actions",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
    // When
    await runStatusRefresh({ showFeedback: true });
    // Then
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.secondaryAction).toBeUndefined();
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")("still reports subtitle dispatch failures when Not connected", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
  mockLaunchCommand.mockRejectedValueOnce(new Error("Cycle Listening Mode is disabled"));
  // When
  await runStatusRefresh({ showFeedback: true });
  // Then
  expect(toast.style).toBe(Toast.Style.Failure);
  expect(toast.title).toBe("Could not refresh subtitles");
  expect(toast.message).toBe(
    "Connect your AirPods or Beats to your Mac and try again. · Listening Mode subtitle: Cycle Listening Mode is disabled",
  );
  expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  expect(toast.show).toHaveBeenCalledOnce();
});

test.skipIf(process.platform !== "darwin")(
  "records the last confirmed state before the status refresh releases the lock",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
    let storeWhileLocked: ConfirmedStateStore | undefined;
    // The status refresh dispatches the subtitle refreshes while it still holds the lock.
    mockLaunchCommand.mockImplementation(async ({ name }) => {
      if (name === "cycle-listening-mode") storeWhileLocked = readConfirmedStateStore();
    });
    // When
    await refreshStatus();
    // Then
    expect(storeWhileLocked?.listeningMode).toMatchObject({
      lastConfirmed: { state: "noise-cancellation" },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
    });
    expect(storeWhileLocked?.conversationAwareness).toMatchObject({
      lastConfirmed: { state: "on" },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
    });
  },
);

test.skipIf(process.platform !== "darwin")(
  "still publishes the status subtitle when the last confirmed state can't be recorded",
  async () => {
    // Given
    using supportDirectory = createSupportDirectory();
    mkdirSync(join(supportDirectory.path, "confirmed-state.json"));
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({ state: "transparency", deviceName: "AirPods Pro" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "off", deviceName: "AirPods Pro" });
    expectConsoleError(
      "Failed to record the last confirmed state",
      expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
    );
    // When
    await refreshStatus();
    // Then
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Transparency ○ · CA ○̸" });
  },
);

test.skipIf(process.platform !== "darwin")("keeps the last confirmed state when a later read fails", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode)
    .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
    .mockRejectedValueOnce(new Error("timeout"));
  vi.mocked(PodsControlCli.getConversationAwareness)
    .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
    .mockRejectedValueOnce(new CliError("unavailable"));
  await refreshStatus();
  // When
  await refreshStatus();
  // Then
  expect(readConfirmedStateStore()).toMatchObject({
    listeningMode: { lastConfirmed: { state: "noise-cancellation" }, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: "unavailable" },
  });
});

test.skipIf(process.platform !== "darwin")("records nothing when the status refresh cannot take the lock", async () => {
  // Given
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
  vi.mocked(Coordination.withSubtitleSnapshotOperation).mockRejectedValueOnce(new Error("lock unavailable"));
  // When
  await refreshStatus();
  // Then
  expect(readConfirmedStateStore()).toEqual({ listeningMode: null, conversationAwareness: null });
});
