import { mkdirSync } from "fs";
import { join } from "path";
import { Clipboard, launchCommand, LaunchType, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { createConfirmedDeviceStatus } from "../fixtures/device-status";
import { createSupportDirectory } from "../fixtures/support-directory";
import type { StatusRecord } from "@/confirmed-state/format";
import type { DeviceStatus } from "@/features/device-status";
import * as PodsControlCli from "@/cli/client";
import { CliError } from "@/cli/errors";
import { readStatusRecord } from "@/confirmed-state/read";
import { refreshStatus, resetStatusSubtitles, runStatusRefresh } from "@/status/refresh";
import * as Coordination from "@/subtitles/coordination";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

vi.mock("@/cli/client", () => ({ getDeviceStatus: vi.fn() }));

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

function createCardFromStatusRecord() {
  return mapConfirmedStateToCard({
    statusRecord: readStatusRecord(),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: Date.now(),
  });
}

function stubDeviceStatus(deviceStatus: DeviceStatus): void {
  vi.mocked(PodsControlCli.getDeviceStatus).mockResolvedValue(deviceStatus);
}

function stubFailedStatusRead(reason: unknown): void {
  vi.mocked(PodsControlCli.getDeviceStatus).mockRejectedValue(reason);
}

const CONFIRMED_STATUS = createConfirmedDeviceStatus("noise-cancellation", "on");

const STATUS_WITHOUT_AUDIO_OUTPUT: DeviceStatus = {
  ...CONFIRMED_STATUS,
  isConfirmedAudioOutput: false,
  conversationAwareness: { outcome: "unavailable" },
};

test.skipIf(process.platform !== "darwin")(
  "reads the device once and dispatches validated subtitle-only contexts",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(CONFIRMED_STATUS);

    const result = await refreshStatus();

    expect(result).toEqual({
      settledDeviceStatus: { status: "fulfilled", value: CONFIRMED_STATUS },
      subtitleDispatch: {
        listeningMode: { status: "fulfilled", value: undefined },
        conversationAwareness: { status: "fulfilled", value: undefined },
      },
    });
    expect(PodsControlCli.getDeviceStatus).toHaveBeenCalledOnce();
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
  stubDeviceStatus(CONFIRMED_STATUS);
  const listeningError = new Error("Cycle Listening Mode is disabled");
  const conversationError = new Error("Conversation Awareness is disabled");
  mockLaunchCommand.mockImplementation(async ({ name }) => {
    if (name === "cycle-listening-mode" && listeningFails) throw listeningError;
    if (name === "toggle-conversation-awareness" && conversationFails) throw conversationError;
  });

  const result = await refreshStatus();

  expect(result.settledDeviceStatus).toEqual({ status: "fulfilled", value: CONFIRMED_STATUS });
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
    stubDeviceStatus({ ...CONFIRMED_STATUS, conversationAwareness: { outcome: "not-supported" } });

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
  stubFailedStatusRead(new CliError(code));

  await refreshStatus();

  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle });
});

test.skipIf(process.platform !== "darwin")(
  "updates the subtitle when the device disconnects and reconnects",
  async () => {
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getDeviceStatus)
      .mockResolvedValueOnce(CONFIRMED_STATUS)
      .mockRejectedValueOnce(new CliError("no-device"))
      .mockResolvedValueOnce(createConfirmedDeviceStatus("transparency", "off"));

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
  "publishes only the listening mode when the device isn't the audio output",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(STATUS_WITHOUT_AUDIO_OUTPUT);

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledExactlyOnceWith({ subtitle: "Noise Cancellation ●" });
  },
);

test.skipIf(process.platform !== "darwin")("stays silent when a background refresh finds Not connected", async () => {
  using supportDirectory = createSupportDirectory();
  stubFailedStatusRead(new CliError("no-device"));

  await runStatusRefresh({ shouldShowFeedback: false });

  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Not connected" });
});

test.skipIf(process.platform !== "darwin")(
  "preserves a previously published subtitle after a transient total read failure",
  async () => {
    using supportDirectory = createSupportDirectory();
    vi.mocked(PodsControlCli.getDeviceStatus)
      .mockResolvedValueOnce(CONFIRMED_STATUS)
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
    stubDeviceStatus(CONFIRMED_STATUS);

    await resetStatusSubtitles();

    expect(PodsControlCli.getDeviceStatus).not.toHaveBeenCalled();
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
  stubDeviceStatus(CONFIRMED_STATUS);
  const error = new Error("Cycle Listening Mode is disabled");
  expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", error);
  mockLaunchCommand.mockRejectedValueOnce(error);

  const result = resetStatusSubtitles();

  await expect(result).resolves.toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("stays silent on a scheduled refresh", async () => {
  using supportDirectory = createSupportDirectory();
  stubDeviceStatus(CONFIRMED_STATUS);

  await runStatusRefresh({ shouldShowFeedback: false });

  expect(mockShowToast).not.toHaveBeenCalled();
  expect(mockLaunchCommand).toHaveBeenCalledTimes(2);
});

test.skipIf(process.platform !== "darwin")(
  "logs each rejected subtitle launch while staying silent in the background",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(CONFIRMED_STATUS);
    const listeningError = new Error("Cycle Listening Mode is disabled");
    const conversationError = new Error("Conversation Awareness is disabled");
    expectConsoleError("Failed to dispatch Cycle Listening Mode subtitle refresh", listeningError);
    expectConsoleError("Failed to dispatch Toggle Conversation Awareness subtitle refresh", conversationError);
    mockLaunchCommand.mockRejectedValueOnce(listeningError).mockRejectedValueOnce(conversationError);

    await runStatusRefresh({ shouldShowFeedback: false });

    expect(mockShowToast).not.toHaveBeenCalled();
  },
);

test.skipIf(process.platform !== "darwin")(
  "keeps Raycast open and reports both confirmed states in a success toast",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(CONFIRMED_STATUS);
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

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
    stubDeviceStatus(CONFIRMED_STATUS);
    const toast = makeToast();
    const error = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(error);

    await runStatusRefresh({ shouldShowFeedback: true });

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
    stubDeviceStatus({ ...CONFIRMED_STATUS, conversationAwareness: { outcome: "not-supported" } });
    const toast = makeToast();
    const launchError = new Error("Cycle Listening Mode is disabled");
    mockShowToast.mockResolvedValueOnce(toast);
    mockLaunchCommand.mockRejectedValueOnce(launchError);

    await runStatusRefresh({ shouldShowFeedback: true });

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
    stubDeviceStatus({ ...CONFIRMED_STATUS, conversationAwareness: { outcome: "not-supported" } });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.title).toBe("Status read");
    expect(toast.message).toBe("Listening Mode: Noise Cancellation ●");
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.secondaryAction).toBeUndefined();
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a success when the listening mode is confirmed and the device isn't the audio output",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(STATUS_WITHOUT_AUDIO_OUTPUT);
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Noise Cancellation ●" });
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.title).toBe("Status read");
    expect(toast.message).toBe("Listening Mode: Noise Cancellation ●");
    expect(toast.primaryAction).toBeUndefined();
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a partial status when Conversation Awareness is unavailable on the audio output",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus({
      ...CONFIRMED_STATUS,
      isConfirmedAudioOutput: true,
      conversationAwareness: { outcome: "unavailable" },
    });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Status partially read");
    expect(toast.message).toBe(
      "Listening Mode: Noise Cancellation ● · Conversation Awareness: This feature is unavailable on your AirPods or Beats right now.",
    );
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports a partial status when the listening mode is unavailable",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus({ ...CONFIRMED_STATUS, listeningMode: { outcome: "unavailable" } });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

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
    stubDeviceStatus({ ...CONFIRMED_STATUS, conversationAwareness: { outcome: "read-failed" } });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Status partially read");
    expect(toast.message).toBe(
      "Listening Mode: Noise Cancellation ● · Conversation Awareness: The CLI could not read status. Check that your AirPods or Beats are connected and try again.",
    );
    expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  },
);

test.skipIf(process.platform !== "darwin")(
  "reports an unavailable read when the other feature is unsupported",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus({
      deviceName: "AirPods Pro",
      isConfirmedAudioOutput: true,
      listeningMode: { outcome: "unavailable" },
      conversationAwareness: { outcome: "not-supported" },
    });
    const toast = makeToast();
    mockShowToast.mockResolvedValueOnce(toast);

    await runStatusRefresh({ shouldShowFeedback: true });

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
    stubFailedStatusRead(new CliError("no-device"));

    await runStatusRefresh({ shouldShowFeedback: true });

    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.primaryAction).toBeUndefined();
    expect(toast.secondaryAction).toBeUndefined();
    expect(toast.title).toBe("Not connected");
    expect(toast.message).toBe("Connect your AirPods or Beats to your Mac and try again.");
    expect(toast.show).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin").each([
  {
    name: "the status read times out",
    stub: () => stubFailedStatusRead(new Error("The pods-control CLI timed out.")),
    message: "The pods-control CLI timed out.",
  },
  {
    name: "both features are Unavailable",
    stub: () =>
      stubDeviceStatus({
        deviceName: "AirPods Pro",
        isConfirmedAudioOutput: true,
        listeningMode: { outcome: "unavailable" },
        conversationAwareness: { outcome: "unavailable" },
      }),
    message: "This feature is unavailable on your AirPods or Beats right now.",
  },
])("reports one failure message when $name", async ({ stub, message }) => {
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  stub();

  await runStatusRefresh({ shouldShowFeedback: true });

  expect(toast.style).toBe(Toast.Style.Failure);
  expect(toast.title).toBe("Failed to read status");
  expect(toast.message).toBe(message);
});

test.skipIf(process.platform !== "darwin")("still reports subtitle dispatch failures when Not connected", async () => {
  using supportDirectory = createSupportDirectory();
  const toast = makeToast();
  mockShowToast.mockResolvedValueOnce(toast);
  stubFailedStatusRead(new CliError("no-device"));
  mockLaunchCommand.mockRejectedValueOnce(new Error("Cycle Listening Mode is disabled"));

  await runStatusRefresh({ shouldShowFeedback: true });

  expect(toast.style).toBe(Toast.Style.Failure);
  expect(toast.title).toBe("Could not refresh subtitles");
  expect(toast.message).toBe(
    "Connect your AirPods or Beats to your Mac and try again. · Listening Mode subtitle: Cycle Listening Mode is disabled",
  );
  expect(toast.primaryAction).toEqual(expect.objectContaining({ title: "Copy Error" }));
  expect(toast.show).toHaveBeenCalledOnce();
});

test.skipIf(process.platform !== "darwin")(
  "saves the status record before the status refresh releases the lock",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(CONFIRMED_STATUS);
    let statusRecordWhileLocked: StatusRecord | null = null;

    // Dispatch is the last chance to inspect the status record before the status refresh releases the lock.
    mockLaunchCommand.mockImplementation(async ({ name }) => {
      if (name === "cycle-listening-mode") statusRecordWhileLocked = readStatusRecord();
    });

    await refreshStatus();

    expect(statusRecordWhileLocked).toMatchObject({
      deviceName: "AirPods Pro",
      listeningMode: { lastConfirmed: { state: "noise-cancellation" } },
      conversationAwareness: { lastConfirmed: { state: "on" } },
    });
  },
);

test.skipIf(process.platform !== "darwin")(
  "still publishes the status subtitle when the status record can't be saved",
  async () => {
    using supportDirectory = createSupportDirectory();
    mkdirSync(join(supportDirectory.path, "confirmed-state.json"));
    stubDeviceStatus(createConfirmedDeviceStatus("transparency", "off"));
    expectConsoleError(
      "Failed to save the status record",
      expect.objectContaining({ code: "EISDIR", syscall: "rename" }),
    );

    await refreshStatus();

    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Transparency ○ · CA Off ○̸" });
  },
);

test.skipIf(process.platform !== "darwin")("records nothing when the status refresh cannot take the lock", async () => {
  using supportDirectory = createSupportDirectory();
  stubDeviceStatus(CONFIRMED_STATUS);
  vi.mocked(Coordination.withSubtitleSnapshotOperation).mockRejectedValueOnce(new Error("lock unavailable"));

  await refreshStatus();

  expect(readStatusRecord()).toBeNull();
});

test.skipIf(process.platform !== "darwin")(
  "the card shows the listening mode and Unavailable when the device isn't the audio output",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(STATUS_WITHOUT_AUDIO_OUTPUT);

    await refreshStatus();

    expect(createCardFromStatusRecord()).toMatchObject({
      kind: "rows",
      deviceRow: { text: "AirPods Pro" },
      featureRows: [
        { id: "listening-mode", text: "Noise Cancellation ●" },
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
] as const)("the card shows $name when the status read returns $errorCode", async ({ errorCode, cardState }) => {
  using supportDirectory = createSupportDirectory();
  stubDeviceStatus(CONFIRMED_STATUS);
  await refreshStatus();
  stubFailedStatusRead(new CliError(errorCode));

  await refreshStatus();

  expect(createCardFromStatusRecord()).toMatchObject({ kind: "empty", state: cardState });
});

test.skipIf(process.platform !== "darwin").each([
  { name: "a read error", reason: new CliError("read-error") },
  { name: "a timeout", reason: new CliError("unknown", null, "The pods-control CLI timed out.") },
  { name: "invalid JSON", reason: new CliError("invalid-response") },
])("the card keeps the last confirmed states with the clock after $name", async ({ reason }) => {
  using supportDirectory = createSupportDirectory();
  stubDeviceStatus(CONFIRMED_STATUS);
  await refreshStatus();
  stubFailedStatusRead(reason);

  await refreshStatus();

  expect(createCardFromStatusRecord()).toMatchObject({
    kind: "rows",
    deviceRow: { text: "AirPods Pro" },
    featureRows: [
      { text: "Noise Cancellation ●", clockTooltip: expect.any(String) },
      { text: "On ●", clockTooltip: expect.any(String) },
    ],
  });
});

test.skipIf(process.platform !== "darwin")(
  "the card shows both features as Unavailable when the status read returns unavailable",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDeviceStatus(CONFIRMED_STATUS);
    await refreshStatus();
    stubFailedStatusRead(new CliError("unavailable"));

    await refreshStatus();

    expect(createCardFromStatusRecord()).toMatchObject({
      kind: "rows",
      featureRows: [{ text: "Unavailable" }, { text: "Unavailable" }],
    });
  },
);
