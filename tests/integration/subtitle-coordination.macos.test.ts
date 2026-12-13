import { spawn } from "child_process";
import { writeFileSync } from "fs";
import { join } from "path";
import { launchCommand, LaunchType, updateCommandMetadata } from "@raycast/api";
import { expect, vi, test } from "vitest";
import { expectConsoleError } from "../console";
import { deferred } from "../fixtures/deferred";
import { createSupportDirectory } from "../fixtures/support-directory";
import type { ConfirmedStateReport, ListeningModes } from "@/features/types";
import * as PodsControlCli from "@/cli/client";
import { type ListeningModeSubtitleRefreshContext } from "@/commands/launch-context";
import { readConfirmedStateStore } from "@/confirmed-state/read";
import { runToggleConversationAwarenessCommand } from "@/controls/conversation-awareness";
import { runSetListeningModeCommand } from "@/controls/listening-mode";
import cycleListeningMode from "@/cycle-listening-mode";
import { refreshStatus } from "@/status/refresh";
import {
  publishCommandSubtitle,
  resetCommandSubtitle,
  reserveSubtitleRevisionForReset,
} from "@/subtitles/coordination";
import toggleConversationAwareness from "@/toggle-conversation-awareness";

vi.mock("@/cli/client", async (importOriginal) => ({
  ...(await importOriginal<typeof PodsControlCli>()),
  cycleListeningMode: vi.fn(),
  getConversationAwareness: vi.fn(),
  getListeningMode: vi.fn(),
  setConversationAwareness: vi.fn(),
  setListeningMode: vi.fn(),
}));

const mockLaunchCommand = vi.mocked(launchCommand);

const mockUpdateCommandMetadata = vi.mocked(updateCommandMetadata);

interface LaunchCall {
  name: string;
  context?: Record<string, unknown> | null;
}

function runLockf(path: string, timeout: string): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const lock = spawn("/usr/bin/lockf", ["-s", "-t", timeout, path, "/usr/bin/true"]);
    lock.once("error", reject);
    lock.once("close", (code) => resolve(code));
  });
}

function stubDevice() {
  vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({ state: "transparency", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.setListeningMode).mockResolvedValue({
    state: "noise-cancellation",
    deviceName: "AirPods Pro",
  });
  vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "off", deviceName: "AirPods Pro" });
  vi.mocked(PodsControlCli.setConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });
}

test.skipIf(process.platform !== "darwin")("clears the subtitle when the confirmed metadata write fails", async () => {
  using supportDirectory = createSupportDirectory();
  stubDevice();
  const error = new Error("metadata failed");
  expectConsoleError("Failed to update the command subtitle", error);
  mockUpdateCommandMetadata.mockRejectedValueOnce(error);

  await runSetListeningModeCommand("noise-cancellation", { updateCycleSubtitle: true });

  expect(PodsControlCli.setListeningMode).toHaveBeenCalledWith("noise-cancellation");
  expect(mockUpdateCommandMetadata.mock.calls.map(([metadata]) => metadata)).toEqual([
    { subtitle: "Noise Cancellation ●" },
    { subtitle: "Pods Control" },
  ]);
});

test.skipIf(process.platform !== "darwin")(
  "refreshes all subtitles after a control action without retaining its operation lock",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    vi.mocked(PodsControlCli.setListeningMode).mockImplementationOnce(async () => {
      vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({ state: "adaptive", deviceName: "AirPods Pro" });
      return { state: "adaptive", deviceName: "AirPods Pro" };
    });
    mockLaunchCommand.mockImplementation(async ({ name, context }) => {
      if (name === "pods-status") {
        await refreshStatus();
      } else if (name === "cycle-listening-mode") {
        await cycleListeningMode({ launchType: LaunchType.Background, launchContext: context } as never);
      } else if (name === "toggle-conversation-awareness") {
        await toggleConversationAwareness({ launchType: LaunchType.Background, launchContext: context } as never);
      }
    });

    await runSetListeningModeCommand("adaptive", { updateCycleSubtitle: true });

    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Adaptive ◑ · CA Off ○̸" });
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Adaptive ◑" });
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Off ○̸" });
    expect(mockLaunchCommand).toHaveBeenCalledTimes(3);
    expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce();
    expect(PodsControlCli.getConversationAwareness).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform !== "darwin")(
  "waits for a status refresh to read the device before a control operation reaches the CLI",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const listeningRead = deferred<ConfirmedStateReport<ListeningModes>>();
    vi.mocked(PodsControlCli.getListeningMode).mockReturnValue(listeningRead.promise);

    const refreshPromise = refreshStatus();
    const running: Promise<unknown>[] = [refreshPromise];
    try {
      await vi.waitFor(() => expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce());
      const controlPromise = runSetListeningModeCommand("noise-cancellation", { updateCycleSubtitle: true });
      running.push(controlPromise);
      await Promise.resolve();

      expect(PodsControlCli.setListeningMode).not.toHaveBeenCalled();
      listeningRead.resolve({ state: "transparency", deviceName: "AirPods Pro" });

      await Promise.all([refreshPromise, controlPromise]);

      expect(PodsControlCli.setListeningMode).toHaveBeenCalledOnce();
      expect(vi.mocked(PodsControlCli.getListeningMode).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(PodsControlCli.setListeningMode).mock.invocationCallOrder[0],
      );
    } finally {
      listeningRead.resolve({ state: "transparency", deviceName: "AirPods Pro" });
      await Promise.allSettled(running);
    }
  },
);

test.skipIf(process.platform !== "darwin")(
  "serializes status snapshots so a later refresh cannot publish before an older one finishes",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const firstRead = deferred<ConfirmedStateReport<ListeningModes>>();
    let readCount = 0;
    vi.mocked(PodsControlCli.getListeningMode).mockImplementation(() => {
      if (readCount++ === 0) {
        return firstRead.promise;
      }
      return Promise.resolve({ state: "noise-cancellation", deviceName: "AirPods Pro" });
    });

    const firstRefresh = refreshStatus();
    const running: Promise<unknown>[] = [firstRefresh];
    try {
      await vi.waitFor(() => expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce());
      const secondRefresh = refreshStatus();
      running.push(secondRefresh);
      await Promise.resolve();

      expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce();
      firstRead.resolve({ state: "transparency", deviceName: "AirPods Pro" });

      await firstRefresh;
      await vi.waitFor(() => expect(PodsControlCli.getListeningMode).toHaveBeenCalledTimes(2));
      await secondRefresh;

      expect(mockUpdateCommandMetadata.mock.calls.map(([metadata]) => metadata.subtitle)).toEqual([
        "Transparency ○ · CA Off ○̸",
        "Noise Cancellation ● · CA Off ○̸",
      ]);
    } finally {
      firstRead.resolve({ state: "transparency", deviceName: "AirPods Pro" });
      await Promise.allSettled(running);
    }
  },
);

test.skipIf(process.platform !== "darwin")(
  "serializes a standalone reset behind an in-flight control operation",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const setResult = deferred<ConfirmedStateReport<ListeningModes>>();
    vi.mocked(PodsControlCli.setListeningMode).mockReturnValue(setResult.promise);

    const controlPromise = runSetListeningModeCommand("noise-cancellation", { updateCycleSubtitle: true });
    const running: Promise<unknown>[] = [controlPromise];
    try {
      await vi.waitFor(() => expect(PodsControlCli.setListeningMode).toHaveBeenCalledOnce());
      const resetPromise = resetCommandSubtitle({ channel: "listening-mode" });
      running.push(resetPromise);
      await Promise.resolve();

      expect(mockUpdateCommandMetadata).not.toHaveBeenCalled();
      setResult.resolve({ state: "noise-cancellation", deviceName: "AirPods Pro" });

      await Promise.all([controlPromise, resetPromise]);

      expect(mockUpdateCommandMetadata.mock.calls.map(([metadata]) => metadata)).toEqual([
        { subtitle: "Noise Cancellation ●" },
        { subtitle: "Pods Control" },
      ]);
    } finally {
      setResult.resolve({ state: "noise-cancellation", deviceName: "AirPods Pro" });
      await Promise.allSettled(running);
    }
  },
);

test.skipIf(process.platform !== "darwin")(
  "ignores a delayed listening-mode dispatch after a newer confirmed set",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const launches: LaunchCall[] = [];
    mockLaunchCommand.mockImplementation(async (options) => {
      launches.push(options);
    });

    await refreshStatus();
    const listeningLaunch = launches.find(({ name }) => name === "cycle-listening-mode");

    expect(listeningLaunch?.context).toEqual(
      expect.objectContaining({
        operation: "refresh-listening-mode-subtitle",
        mode: "transparency",
        revision: expect.any(String),
      }),
    );

    await runSetListeningModeCommand("noise-cancellation", { updateCycleSubtitle: true });

    const metadataCallCountAfterSet = mockUpdateCommandMetadata.mock.calls.length;

    await cycleListeningMode({
      launchType: LaunchType.Background,
      arguments: undefined,
      launchContext: listeningLaunch?.context as unknown as ListeningModeSubtitleRefreshContext,
    } as never);

    expect(mockUpdateCommandMetadata.mock.calls.length).toBe(metadataCallCountAfterSet);
    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "Noise Cancellation ●" });
  },
);

test.skipIf(process.platform !== "darwin")(
  "ignores a delayed Conversation Awareness dispatch after a newer confirmed toggle",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const launches: LaunchCall[] = [];
    mockLaunchCommand.mockImplementation(async (options) => {
      launches.push(options);
    });

    await refreshStatus();
    const conversationLaunch = launches.find(({ name }) => name === "toggle-conversation-awareness");

    expect(conversationLaunch?.context).toEqual(
      expect.objectContaining({
        operation: "refresh-conversation-awareness-subtitle",
        state: "off",
        revision: expect.any(String),
      }),
    );

    await runToggleConversationAwarenessCommand();

    const metadataCallCountAfterToggle = mockUpdateCommandMetadata.mock.calls.length;

    await toggleConversationAwareness({
      launchType: LaunchType.Background,
      arguments: undefined,
      launchContext: conversationLaunch?.context,
    } as never);

    expect(mockUpdateCommandMetadata.mock.calls.length).toBe(metadataCallCountAfterToggle);
    expect(mockUpdateCommandMetadata).toHaveBeenLastCalledWith({ subtitle: "On ●" });
  },
);

test.skipIf(process.platform !== "darwin")(
  "re-reads legacy null refresh contexts instead of clearing a current subtitle",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    vi.mocked(PodsControlCli.getListeningMode).mockResolvedValue({
      state: "noise-cancellation",
      deviceName: "AirPods Pro",
    });

    await cycleListeningMode({
      launchType: LaunchType.Background,
      arguments: undefined,
      launchContext: { operation: "refresh-listening-mode-subtitle", mode: null },
    } as never);

    expect(PodsControlCli.getListeningMode).toHaveBeenCalledOnce();
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Noise Cancellation ●" });
    expect(mockUpdateCommandMetadata).not.toHaveBeenCalledWith({ subtitle: null });
  },
);

test.skipIf(process.platform !== "darwin")(
  "re-reads legacy Conversation Awareness null contexts instead of clearing a current subtitle",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    vi.mocked(PodsControlCli.getConversationAwareness).mockResolvedValue({ state: "on", deviceName: "AirPods Pro" });

    await toggleConversationAwareness({
      launchType: LaunchType.Background,
      arguments: undefined,
      launchContext: { operation: "refresh-conversation-awareness-subtitle", state: null },
    } as never);

    expect(PodsControlCli.getConversationAwareness).toHaveBeenCalledOnce();
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "On ●" });
    expect(mockUpdateCommandMetadata).not.toHaveBeenCalledWith({ subtitle: null });
  },
);

test.skipIf(process.platform !== "darwin").each(["missing", "malformed"] as const)(
  "does not accept an old token after %s state recovery",
  async (kind) => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const statePath = join(supportDirectory.path, "subtitle-metadata.json");
    if (kind === "malformed") writeFileSync(statePath, "{broken", "utf8");

    await publishCommandSubtitle("Stale", { channel: "listening-mode", revision: "old-token" });

    expect(mockUpdateCommandMetadata).not.toHaveBeenCalled();

    const freshRevision = await reserveSubtitleRevisionForReset("listening-mode");
    await publishCommandSubtitle("Fresh", { channel: "listening-mode", revision: freshRevision });

    expect(freshRevision).not.toBe("old-token");
    expect(mockUpdateCommandMetadata).toHaveBeenCalledWith({ subtitle: "Fresh" });
  },
);

test.skipIf(process.platform !== "darwin")(
  "holds the production operation lock across an awaited control call",
  async () => {
    using supportDirectory = createSupportDirectory();
    stubDevice();
    const setResult = deferred<ConfirmedStateReport<ListeningModes>>();
    vi.mocked(PodsControlCli.setListeningMode).mockReturnValue(setResult.promise);

    const controlPromise = runSetListeningModeCommand("noise-cancellation", { updateCycleSubtitle: true });
    const lockPath = join(supportDirectory.path, "subtitle-operation.lock");
    try {
      await vi.waitFor(() => expect(PodsControlCli.setListeningMode).toHaveBeenCalledOnce());

      await expect(runLockf(lockPath, "0")).resolves.toBe(75);
    } finally {
      setResult.resolve({ state: "noise-cancellation", deviceName: "AirPods Pro" });
      await controlPromise;
    }

    await expect(runLockf(lockPath, "0")).resolves.toBe(0);
  },
);

test.skipIf(process.platform !== "darwin")("a background subtitle dispatch records nothing", async () => {
  using supportDirectory = createSupportDirectory();
  stubDevice();

  await cycleListeningMode({
    launchType: LaunchType.Background,
    arguments: undefined,
    launchContext: { operation: "refresh-listening-mode-subtitle", mode: "adaptive", revision: "dispatch-revision" },
  } as never);
  await toggleConversationAwareness({
    launchType: LaunchType.Background,
    arguments: undefined,
    launchContext: { operation: "refresh-conversation-awareness-subtitle", state: "on", revision: "dispatch-revision" },
  } as never);

  expect(readConfirmedStateStore()).toEqual({ listeningMode: null, conversationAwareness: null });
});
