import { expect, vi, test } from "vitest";
import type * as CliModule from "@/cli/transport";
import type { CliStatusDevice } from "@/cli/types";
import {
  cycleListeningMode,
  getConversationAwareness,
  getDeviceStatus,
  setConversationAwareness,
  setListeningMode,
} from "@/cli/client";
import { CliError, CliStatusError } from "@/cli/errors";
import { runCliResource, runCliStatus } from "@/cli/transport";

vi.mock("@/cli/transport", async (importOriginal) => {
  const actual = await importOriginal<typeof CliModule>();
  return { ...actual, runCliResource: vi.fn(), runCliStatus: vi.fn() };
});

const mockRunCli = vi.mocked(runCliResource);
const mockRunCliStatus = vi.mocked(runCliStatus);

test.each([
  ["off", "off"],
  ["transparency", "transparency"],
  ["adaptive", "adaptive"],
  ["noise-cancellation", "noise-cancellation"],
] as const)("sets %s using the canonical CLI token", async (mode, token) => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", listeningMode: token });

  const result = setListeningMode(mode);

  await expect(result).resolves.toEqual({ state: mode, deviceName: "AirPods" });
  expect(mockRunCli).toHaveBeenCalledWith(["listening-mode", "set", token]);
});

test("treats a no-op with the requested confirmed mode as success", async () => {
  mockRunCli.mockRejectedValue(
    new CliError("no-op", { result: "error", device: "AirPods", listeningMode: "noise-cancellation" }),
  );

  const result = setListeningMode("noise-cancellation");

  await expect(result).resolves.toEqual({ state: "noise-cancellation", deviceName: "AirPods" });
});

test("rejects a successful set response that confirms a different mode", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", listeningMode: "transparency" });

  const result = setListeningMode("noise-cancellation");

  await expect(result).rejects.toMatchObject({
    code: "no-op",
    payload: expect.objectContaining({ listeningMode: "transparency" }),
  });
});

test("cycles a selected set in CLI order supplied by the workflow", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", listeningMode: "adaptive" });

  const result = cycleListeningMode(["off", "adaptive", "noise-cancellation"]);

  await expect(result).resolves.toEqual({ state: "adaptive", deviceName: "AirPods" });
  expect(mockRunCli).toHaveBeenCalledWith(["listening-mode", "cycle", "--modes", "off,adaptive,noise-cancellation"]);
});

test("uses a bare CLI cycle when no selected set is supplied", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", listeningMode: "off" });

  await cycleListeningMode();

  expect(mockRunCli).toHaveBeenCalledWith(["listening-mode", "cycle"]);
});

test("reads the listed device's name and both features with one status call", async () => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [
      {
        device: "AirPods Pro",
        isSelectedAudioOutput: true,
        listeningMode: "noise-cancellation",
        conversationAwareness: "on",
      },
    ],
  });

  const result = getDeviceStatus();

  await expect(result).resolves.toEqual({
    deviceName: "AirPods Pro",
    isConfirmedAudioOutput: true,
    listeningMode: { outcome: "confirmed", state: "noise-cancellation" },
    conversationAwareness: { outcome: "confirmed", state: "on" },
  });
  expect(mockRunCliStatus).toHaveBeenCalledOnce();
  expect(mockRunCli).not.toHaveBeenCalled();
});

test.each([
  { name: "isn't the audio output", isSelectedAudioOutput: false },
  { name: "isn't confirmed as the audio output", isSelectedAudioOutput: null },
])("uses the only listed device when it $name", async ({ isSelectedAudioOutput }) => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [
      { device: "AirPods Pro", isSelectedAudioOutput, listeningMode: "transparency", conversationAwareness: null },
    ],
  });

  const result = getDeviceStatus();

  await expect(result).resolves.toEqual({
    deviceName: "AirPods Pro",
    isConfirmedAudioOutput: false,
    listeningMode: { outcome: "confirmed", state: "transparency" },
    conversationAwareness: { outcome: "unavailable" },
  });
});

test("uses the audio output when several devices are listed", async () => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [
      { device: "Studio Beats", isSelectedAudioOutput: null, listeningMode: "adaptive" },
      { device: "AirPods Pro", isSelectedAudioOutput: true, listeningMode: "off", conversationAwareness: "off" },
    ],
  });

  const result = getDeviceStatus();

  await expect(result).resolves.toMatchObject({ deviceName: "AirPods Pro" });
});

test("finds Multiple devices connected when none of several is confirmed as the audio output", async () => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [
      { device: "Studio Beats", isSelectedAudioOutput: false, listeningMode: "adaptive" },
      { device: "AirPods Pro", isSelectedAudioOutput: null, listeningMode: "off", conversationAwareness: "off" },
    ],
  });

  const result = getDeviceStatus();

  await expect(result).rejects.toMatchObject({ code: "ambiguous-device" });
});

test.each([
  { name: "missing from the entry", entry: {}, outcome: "not-supported" },
  {
    name: "null with a read error for another field",
    entry: { conversationAwareness: null, errors: { isSelectedAudioInput: "read-error" } },
    outcome: "unavailable",
  },
  {
    name: "null with its own read error",
    entry: { conversationAwareness: null, errors: { conversationAwareness: "read-error" } },
    outcome: "read-failed",
  },
  { name: "an unknown state", entry: { conversationAwareness: "automatic" }, outcome: "read-failed" },
])("reads Conversation Awareness as $outcome when it is $name", async ({ entry, outcome }) => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [{ device: "AirPods Pro", isSelectedAudioOutput: true, listeningMode: "transparency", ...entry }],
  });

  const result = getDeviceStatus();

  await expect(result).resolves.toMatchObject({
    listeningMode: { outcome: "confirmed", state: "transparency" },
    conversationAwareness: { outcome },
  });
});

test.each([
  { name: "null with no read error", entry: { listeningMode: null }, outcome: "unavailable" },
  {
    name: "null with its own read error",
    entry: { listeningMode: null, errors: { listeningMode: "read-error" } },
    outcome: "read-failed",
  },
  ...["", "future-mode", "toString", "constructor", "__proto__"].map((listeningMode) => ({
    name: `the unknown mode "${listeningMode}"`,
    entry: { listeningMode },
    outcome: "read-failed",
  })),
])("reads the listening mode as $outcome when it is $name", async ({ entry, outcome }) => {
  mockRunCliStatus.mockResolvedValue({
    result: "ok",
    devices: [{ device: "AirPods Pro", isSelectedAudioOutput: true, conversationAwareness: "on", ...entry }],
  });

  const result = getDeviceStatus();

  await expect(result).resolves.toMatchObject({
    listeningMode: { outcome },
    conversationAwareness: { outcome: "confirmed", state: "on" },
  });
});

function createUnreadDevice(device: string, isSelectedAudioOutput: boolean | null = null): CliStatusDevice {
  return {
    device,
    isSelectedAudioOutput,
    listeningMode: null,
    conversationAwareness: null,
    errors: { listeningMode: "read-error", conversationAwareness: "read-error" },
  };
}

test.each([
  {
    name: "the only listed device",
    devices: [createUnreadDevice("Beats Fit Pro")],
    isConfirmedAudioOutput: false,
  },
  {
    name: "the audio output among several",
    devices: [createUnreadDevice("AirPods Pro"), createUnreadDevice("Beats Fit Pro", true)],
    isConfirmedAudioOutput: true,
  },
])("names $name when the status read fails for every device", async ({ devices, isConfirmedAudioOutput }) => {
  mockRunCliStatus.mockRejectedValue(
    new CliStatusError("read-error", { result: "error", error: "read-error", devices }),
  );

  const result = getDeviceStatus();

  await expect(result).resolves.toEqual({
    deviceName: "Beats Fit Pro",
    isConfirmedAudioOutput,
    listeningMode: { outcome: "read-failed" },
    conversationAwareness: { outcome: "read-failed" },
  });
});

test.each([
  { name: "lists no device", devices: [] },
  {
    name: "lists several devices with none confirmed as the audio output",
    devices: [createUnreadDevice("AirPods Pro"), createUnreadDevice("Beats Fit Pro")],
  },
])("rejects with the original read error when it $name", async ({ devices }) => {
  const readError = new CliStatusError("read-error", { result: "error", error: "read-error", devices });
  mockRunCliStatus.mockRejectedValue(readError);

  const result = getDeviceStatus();

  await expect(result).rejects.toBe(readError);
});

test("reads no device name when the CLI confirms a change without one", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: null, listeningMode: "transparency" });

  const result = setListeningMode("transparency");

  await expect(result).resolves.toEqual({ state: "transparency", deviceName: null });
});

test.each([null, "", "future-mode", "toString", "constructor", "__proto__"])(
  "rejects a change that returns the invalid listening mode %s",
  async (listeningMode) => {
    mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", listeningMode });

    const result = cycleListeningMode();

    await expect(result).rejects.toMatchObject({ code: "invalid-response" });
  },
);

test("gets Conversation Awareness", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", conversationAwareness: "on" });

  const result = getConversationAwareness();

  await expect(result).resolves.toEqual({ state: "on", deviceName: "AirPods" });
  expect(mockRunCli).toHaveBeenCalledWith(["conversation-awareness", "get"]);
});

test("treats unavailable Conversation Awareness as unsupported", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "Other Headphones", conversationAwareness: null });

  const result = getConversationAwareness();

  await expect(result).rejects.toMatchObject({ code: "unsupported" });
});

test("rejects a response that omits Conversation Awareness state", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods" });

  const result = getConversationAwareness();

  await expect(result).rejects.toMatchObject({ code: "invalid-response" });
});

test("rejects an unknown Conversation Awareness state", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", conversationAwareness: "automatic" });

  const result = getConversationAwareness();

  await expect(result).rejects.toMatchObject({ code: "invalid-response" });
});

test("sets and confirms Conversation Awareness", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", conversationAwareness: "off" });

  const result = setConversationAwareness("off");

  await expect(result).resolves.toEqual({ state: "off", deviceName: "AirPods" });
  expect(mockRunCli).toHaveBeenCalledWith(["conversation-awareness", "set", "off"]);
});

test("treats a confirmed Conversation Awareness no-op as success", async () => {
  mockRunCli.mockRejectedValue(
    new CliError("no-op", { result: "error", device: "AirPods", conversationAwareness: "on" }),
  );

  const result = setConversationAwareness("on");

  await expect(result).resolves.toEqual({ state: "on", deviceName: "AirPods" });
});

test("rejects an unknown state returned after setting Conversation Awareness", async () => {
  mockRunCli.mockResolvedValue({ result: "ok", device: "AirPods", conversationAwareness: "automatic" });

  const result = setConversationAwareness("on");

  await expect(result).rejects.toMatchObject({ code: "invalid-response" });
});
