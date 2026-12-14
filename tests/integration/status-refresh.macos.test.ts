import { mkdirSync } from "fs";
import { join } from "path";
import { Clipboard, launchCommand, LaunchType, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { createSupportDirectory } from "../fixtures/support-directory";
import type { ConfirmedStateStore } from "@/confirmed-state/format";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";
import * as PodsControlCli from "@/cli/client";
import { CliError } from "@/cli/errors";
import { readConfirmedStateStore } from "@/confirmed-state/read";
import { refreshStatus, resetStatusSubtitles, runStatusRefresh } from "@/status/refresh";
import * as Coordination from "@/subtitles/coordination";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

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

function createCardFromRecordedState() {
  return mapConfirmedStateToCard({
    store: readConfirmedStateStore(),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: Date.now(),
  });
}

function stubConfirmedStateReports({
  listeningMode,
  conversationAwareness,
}: {
  listeningMode?: ListeningModes;
  conversationAwareness?: ConversationAwarenessState;
}): void {
  if (listeningMode) {
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({ state: listeningMode, deviceName: "AirPods Pro" });
  }
  if (conversationAwareness) {
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({
      state: conversationAwareness,
      deviceName: "AirPods Pro",
    });
  }
}

test.skipIf(process.platform !== "darwin")(
  "reads each status once and dispatches validated subtitle-only contexts",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });

    const result = await refreshStatus();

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
      subtitle: "Noise Cancellation ● · CA On ●",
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
  using supportDirectory = createSupportDirectory();
  stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
  const listeningError = new Error("Cycle Listening Mode is disabled");
  const conversationError = new Error("Conversation Awareness is disabled");
  mockLaunchCommand.mockImplementation(async ({ name }) => {
    if (name === "cycle-listening-mode" && listeningFails) throw listeningError;
    if (name === "toggle-conversation-awareness" && conversationFails) throw conversationError;
  });

  const result = await refreshStatus();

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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));

    await refreshStatus();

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
  using supportDirectory = createSupportDirectory();
  const error = new CliError(code);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(error);
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(error);

  await refreshStatus();

  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle });
});

test.skipIf(process.platform !== "darwin")(
  "updates the subtitle when the device disconnects and reconnects",
  async () => {
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode)
      .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
      .mockRejectedValueOnce(new CliError("no-device"))
      .mockResolvedValueOnce({ state: "transparency", deviceName: "AirPods Pro" });
    vi.mocked(PodsControlCli.getConversationAwareness)
      .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
      .mockRejectedValueOnce(new CliError("no-device"))
      .mockResolvedValueOnce({ state: "off", deviceName: "AirPods Pro" });

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Noise Cancellation ● · CA On ●" });

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Not connected" });

    await refreshStatus();

    expect(mockUpdateCommandMetadata.mock.calls).toEqual([
      [{ subtitle: "Noise Cancellation ● · CA On ●" }],
      [{ subtitle: "Not connected" }],
      [{ subtitle: "Transparency ○ · CA Off ○̸" }],
    ]);
  },
);

test.skipIf(process.platform !== "darwin")(
  "keeps a confirmed reading when the other read reports Not connected",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ●" });
  },
);

test.skipIf(process.platform !== "darwin")("reports Not connected when the other read fails transiently", async () => {
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new Error("timeout"));

  await runStatusRefresh({ showFeedback: true });

  expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Not connected" });
  expect(toast.style).toBe(Toast.Style.Success);
  expect(toast.title).toBe("Not connected");
  expect(toast.message).toBe("Connect your AirPods or Beats to your Mac and try again.");
  expect(toast.primaryAction).toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("stays silent when a background refresh finds Not connected", async () => {
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));

  await runStatusRefresh({ showFeedback: false });

  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Not connected" });
});

test.skipIf(process.platform !== "darwin")(
  "preserves a previously published subtitle after a transient total read failure",
  async () => {
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode)
      .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
      .mockRejectedValue(new Error("timeout"));
    vi.mocked(PodsControlCli.getConversationAwareness)
      .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
      .mockRejectedValue(new Error("timeout"));

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ● · CA On ●" });

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ● · CA On ●" });
  },
);

test.skipIf(process.platform !== "darwin")(
  "dispatches neutral subtitles without querying the CLI during setup fallback",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });

    await resetStatusSubtitles();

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
  using supportDirectory = createSupportDirectory();
  stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
  const error = new Error("Cycle Listening Mode is disabled");
  expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", error);
  mockLaunchCommand.mockRejectedValueOnce(error);

  const result = resetStatusSubtitles();

  await expect(result).resolves.toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("stays silent on a scheduled refresh", async () => {
  using supportDirectory = createSupportDirectory();
  stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });

  await runStatusRefresh({ showFeedback: false });

  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockLaunchCommand).toHaveBeenCalledTimes(2);
});

test.skipIf(process.platform !== "darwin")(
  "logs each rejected subtitle launch while staying silent in the background",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
    const listeningError = new Error("Cycle Listening Mode is disabled");
    const conversationError = new Error("Conversation Awareness is disabled");
    expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", listeningError);
    expectConsoleError("Failed to dispatch Toggle Conversation Awareness subtitle refresh", conversationError);
    mockLaunchCommand.mockRejectedValueOnce(listeningError).mockRejectedValueOnce(conversationError);

    await runStatusRefresh({ showFeedback: false });

    expect(mockShowToast).not.toHaveBeenCalled();
  },
);

test.skipIf(process.platform !== "darwin")(
  "keeps Raycast open and reports both confirmed states in a success toast",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
    const toast = makeToast();
    const error = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(error);

    await runStatusRefresh({ showFeedback: true });

    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.message).toBe(
      "Listening Mode: Noise Cancellation ● · Conversation Awareness: On ● · Listening Mode subtitle: Cycle Listening Mode is disabled",
    );
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));

    await toast.primaryAction?.onAction(toast);

    expect(Clipboard.copy).toHaveBeenCalledWith(toast.message);
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a subtitle launch failure when Conversation Awareness is unsupported",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    const toast = makeToast();
    const launchError = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(launchError);

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("unavailable"));
    stubConfirmedStateReports({ conversationAwareness: "on" });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ showFeedback: true });

    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "CA On ●" });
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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("read-error"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("unavailable"));
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("unsupported"));
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);
    vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));

    await runStatusRefresh({ showFeedback: true });

    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.secondaryAction).toBeUndefined();
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")("still reports subtitle dispatch failures when Not connected", async () => {
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError("no-device"));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));
  mockLaunchCommand.mockRejectedValueOnce(new Error("Cycle Listening Mode is disabled"));

  await runStatusRefresh({ showFeedback: true });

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
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
    let storeWhileLocked: ConfirmedStateStore | undefined;

    // Dispatch is the last chance to inspect the store before the status refresh releases the lock.
    mockLaunchCommand.mockImplementation(async ({ name }) => {
      if (name === "cycle-listening-mode") storeWhileLocked = readConfirmedStateStore();
    });

    await refreshStatus();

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
    using supportDirectory = createSupportDirectory();
    mkdirSync(join(supportDirectory.path, "confirmed-state.json"));
    stubConfirmedStateReports({ listeningMode: "transparency", conversationAwareness: "off" });
    expectConsoleError(
      "Failed to record the last confirmed state",
      expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
    );

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Transparency ○ · CA Off ○̸" });
  },
);

test.skipIf(process.platform !== "darwin")("keeps the last confirmed state when a later read fails", async () => {
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode)
    .mockResolvedValueOnce({ state: "noise-cancellation", deviceName: "AirPods Pro" })
    .mockRejectedValueOnce(new Error("timeout"));
  vi.mocked(PodsControlCli.getConversationAwareness)
    .mockResolvedValueOnce({ state: "on", deviceName: "AirPods Pro" })
    .mockRejectedValueOnce(new CliError("unavailable"));
  await refreshStatus();

  await refreshStatus();

  expect(readConfirmedStateStore()).toMatchObject({
    listeningMode: { lastConfirmed: { state: "noise-cancellation" }, latestReadOutcome: "read-failed" },
    conversationAwareness: { lastConfirmed: { state: "on" }, latestReadOutcome: "unavailable" },
  });
});

test.skipIf(process.platform !== "darwin")("records nothing when the status refresh cannot take the lock", async () => {
  using supportDirectory = createSupportDirectory();
  stubConfirmedStateReports({ listeningMode: "noise-cancellation", conversationAwareness: "on" });
  vi.mocked(Coordination.withSubtitleSnapshotOperation).mockRejectedValueOnce(new Error("lock unavailable"));

  await refreshStatus();

  expect(readConfirmedStateStore()).toEqual({ listeningMode: null, conversationAwareness: null });
});

test.skipIf(process.platform !== "darwin")(
  "the card shows the listening mode and Unavailable when the device isn't the audio output",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubConfirmedStateReports({ listeningMode: "transparency" });
    vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError("no-device"));

    await refreshStatus();

    expect(createCardFromRecordedState()).toMatchObject({
      kind: "rows",
      deviceRow: { text: "AirPods Pro" },
      featureRows: [
        { id: "listening-mode", text: "Transparency ○" },
        {
          id: "conversation-awareness",
          text: "Unavailable",
          iconTooltip: "Conversation Awareness is Unavailable while AirPods Pro isn't the audio output.",
        },
      ],
    });
  },
);

test.skipIf(process.platform !== "darwin").each([
  { name: "Not connected", errorCode: "no-device", cardState: "not-connected" },
  { name: "Multiple devices", errorCode: "ambiguous-device", cardState: "multiple-devices-connected" },
] as const)("the card shows $name when both reads return $errorCode", async ({ errorCode, cardState }) => {
  using supportDirectory = createSupportDirectory();
  vi.mocked(PodsControlCli.getListeningMode).mockRejectedValue(new CliError(errorCode));
  vi.mocked(PodsControlCli.getConversationAwareness).mockRejectedValue(new CliError(errorCode));

  await refreshStatus();

  expect(createCardFromRecordedState()).toMatchObject({ kind: "empty", state: cardState });
});
