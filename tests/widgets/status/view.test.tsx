// @vitest-environment happy-dom
/// <reference lib="dom" />
import { type FSWatcher, readdirSync, watch, writeFileSync } from "fs";
import { join } from "path";
import { launchCommand, openExtensionPreferences } from "@raycast/api";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { deferred } from "../../fixtures/deferred";
import { createSupportDirectory } from "../../fixtures/support-directory";
import type { StatusRecord } from "@/confirmed-state/format";
import type * as RaycastApi from "@raycast/api";
import type * as Fs from "fs";
import { isCliInstalled } from "@/cli/discovery";
import PodsStatusWidget from "@/widgets/status";

vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  return { ...actual, watch: vi.fn() };
});

vi.mock("@/cli/discovery", () => ({ isCliInstalled: vi.fn() }));

const renderWidgetList = vi.hoisted(() => vi.fn());

vi.mock("@raycast/api", async (importOriginal) => {
  const actual = await importOriginal<typeof RaycastApi>();
  const List = Object.assign((props: RaycastApi.Widget.List.Props) => {
    renderWidgetList();
    return actual.Widget.List(props);
  }, actual.Widget.List);
  return { ...actual, Widget: { ...actual.Widget, List } };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AN_HOUR_AGO_EPOCH_MILLISECONDS = Date.now() - 3_600_000;
const EXTENSION_ASSETS_PATH = join(__dirname, "../../../extension/assets");

function writeStatusRecord(supportPath: string, statusRecord: StatusRecord) {
  writeFileSync(join(supportPath, "confirmed-state.json"), JSON.stringify({ formatVersion: 2, ...statusRecord }));
}

function createConfirmedStatusRecord(
  listeningMode: "transparency" | "noise-cancellation",
  conversationAwareness: "on" | "off",
  confirmedAt = AN_HOUR_AGO_EPOCH_MILLISECONDS,
): StatusRecord {
  return {
    deviceName: "AirPods Pro",
    connectionOutcome: null,
    latestReadFinishedAtEpochMilliseconds: confirmedAt,
    listeningMode: {
      lastConfirmed: { state: listeningMode, confirmedAtEpochMilliseconds: confirmedAt },
      latestReadOutcome: "confirmed",
    },
    conversationAwareness: {
      lastConfirmed: { state: conversationAwareness, confirmedAtEpochMilliseconds: confirmedAt },
      latestReadOutcome: "confirmed",
    },
  };
}

// Simulate a write between the initial read and watcher registration.
function stubFolderWatch(beforeWatchStarts?: () => void) {
  const close = vi.fn();
  let notify: ((eventType: string, fileName: string | null) => void) | undefined;
  vi.mocked(watch).mockImplementation(((_path: string, listener: typeof notify) => {
    beforeWatchStarts?.();
    notify = listener;
    return { close, on: vi.fn() } as unknown as FSWatcher;
  }) as unknown as typeof watch);
  return {
    close,
    async emit(fileName: string) {
      await act(async () => notify?.("rename", fileName));
    },
  };
}

function createWidgetView() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let isUnmounted = false;
  function unmount() {
    if (!isUnmounted) act(() => root.unmount());
    isUnmounted = true;
  }
  return {
    container,
    unmount,
    async render() {
      await act(async () => root.render(<PodsStatusWidget />));
    },
    isLoading() {
      return container.querySelector('[data-testid="widget-list"]')?.getAttribute("data-loading");
    },
    layout() {
      return container.querySelector('[data-testid="widget-list"]')?.getAttribute("data-layout");
    },
    rowTexts() {
      return Array.from(
        container.querySelectorAll('[data-testid="widget-list-item-subtitle"]'),
        (element) => element.textContent,
      );
    },
    rowClockCounts() {
      return Array.from(
        container.querySelectorAll('[data-testid="widget-list-item"]'),
        (row) => row.querySelectorAll('[data-testid="widget-list-item-accessory"]').length,
      );
    },
    rowIds() {
      return Array.from(container.querySelectorAll('[data-testid="widget-list-item"]'), (row) =>
        row.getAttribute("data-item-id"),
      );
    },
    readRowIconSource(rowId: string) {
      return container
        .querySelector(`[data-testid="widget-list-item"][data-item-id="${rowId}"]`)
        ?.getAttribute("data-icon-source");
    },
    rowTextColor(rowId: string) {
      return container
        .querySelector(
          `[data-testid="widget-list-item"][data-item-id="${rowId}"] [data-testid="widget-list-item-subtitle"]`,
        )
        ?.getAttribute("data-color");
    },
    cardActions() {
      return Array.from(
        container.querySelectorAll('[data-testid="widget-list-actions"] [data-action-title]'),
        (element) => element.getAttribute("data-action-title"),
      );
    },
    async clickCardAction(title: string) {
      const button = container.querySelector<HTMLButtonElement>(
        `[data-testid="widget-list-actions"] [data-action-title="${title}"]`,
      );
      expect(button).not.toBeNull();
      await act(async () => button?.click());
    },
    [Symbol.dispose]: () => {
      unmount();
      container.remove();
    },
  };
}

test("shows the status record on its first render with isLoading false, then launches Refresh Pods Status", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  using view = createWidgetView();
  const launch = deferred<void>();
  const rowTextsAtLaunch: Array<Array<string | null>> = [];
  vi.mocked(launchCommand).mockImplementation(() => {
    rowTextsAtLaunch.push(view.rowTexts());
    return launch.promise;
  });

  await view.render();

  expect(view.isLoading()).toBe("false");
  expect(view.layout()).toBe("rows");
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
  expect(rowTextsAtLaunch).toEqual([["AirPods Pro", "Transparency ○", "On ●"]]);

  await act(async () => launch.resolve());

  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
});

test("shows each feature's own icon on its row", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();

  await view.render();

  expect(view.readRowIconSource("listening-mode")).toBe("icons/listening-mode-silhouette.svg");
  expect(view.readRowIconSource("conversation-awareness")).toBe("icons/conversation-awareness-silhouette.svg");
});

test("ships an asset file for each feature row's icon", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  const assetPaths = readdirSync(EXTENSION_ASSETS_PATH, { recursive: true });

  await view.render();

  const featureRowIconSources = [
    view.readRowIconSource("listening-mode"),
    view.readRowIconSource("conversation-awareness"),
  ];
  expect(assetPaths).toEqual(expect.arrayContaining(featureRowIconSources));
});

test("re-reads the status record when a watch event names its file, and not for another file", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  writeStatusRecord(support.path, createConfirmedStatusRecord("noise-cancellation", "off"));

  await folderWatch.emit("subtitle-metadata.json");

  expect(vi.mocked(watch).mock.calls[0]?.[0]).toBe(support.path);
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);

  await folderWatch.emit("confirmed-state.json");

  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "Off ○̸"]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
});

test("renders the card again only when a write changes what it shows", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  const rendersBeforeWrites = renderWidgetList.mock.calls.length;
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on", Date.now()));

  await folderWatch.emit("confirmed-state.json");
  await folderWatch.emit("confirmed-state.json");

  expect(renderWidgetList.mock.calls.length - rendersBeforeWrites).toBe(0);

  writeStatusRecord(support.path, createConfirmedStatusRecord("noise-cancellation", "on", Date.now()));
  await folderWatch.emit("confirmed-state.json");

  expect(renderWidgetList.mock.calls.length - rendersBeforeWrites).toBe(1);
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "On ●"]);
});

test("shows a status record written between the first render's read and the start of the watch", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch(() => writeStatusRecord(support.path, createConfirmedStatusRecord("noise-cancellation", "off")));
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();

  await view.render();

  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "Off ○̸"]);
});

test("closes the folder watch when the widget refresh ends", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();

  view.unmount();

  expect(folderWatch.close).toHaveBeenCalledTimes(1);
});

test("offers Open Extension Settings and shows the clock on each feature row after this widget refresh finds Refresh Pods Status turned off", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  const error = new Error("No enabled command: raulg/pods-control/pods-status");
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);
  vi.mocked(openExtensionPreferences).mockResolvedValue();
  using view = createWidgetView();

  await view.render();

  expect(view.cardActions()).toEqual([
    "Cycle Listening Mode",
    "Toggle Conversation Awareness",
    "Open Extension Settings",
    "Open Bluetooth Settings",
  ]);
  expect(view.rowClockCounts()).toEqual([0, 1, 1]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);

  await view.clickCardAction("Open Extension Settings");

  expect(openExtensionPreferences).toHaveBeenCalledTimes(1);
});

test("a card action launches its control command user-initiated", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  vi.mocked(launchCommand).mockClear();

  await view.clickCardAction("Toggle Conversation Awareness");

  expect(vi.mocked(launchCommand).mock.calls).toEqual([
    [{ name: "toggle-conversation-awareness", type: "userInitiated" }],
  ]);
});

test("shows the CLI not installed card as rows offering Manage CLI when the CLI is missing", async () => {
  using support = createSupportDirectory();
  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(false);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();

  await view.render();

  expect(view.layout()).toBe("rows");
  expect(view.rowIds()).toEqual(["cli-not-installed", "manage-cli"]);
  expect(view.rowTextColor("cli-not-installed")).toBe("raycast-orange");
  expect(view.cardActions()).toEqual(["Manage CLI"]);
});

test("shows Couldn't read status when the status refresh request settles and nothing was read", async () => {
  using support = createSupportDirectory();
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  const launch = deferred<void>();
  vi.mocked(launchCommand).mockReturnValue(launch.promise);
  using view = createWidgetView();

  await view.render();

  expect(view.rowIds()).toEqual(["device"]);

  await act(async () => launch.resolve());

  expect(view.rowIds()).toEqual(["device", "couldnt-read-status", "manage-cli"]);
  expect(view.cardActions()).toEqual(["Refresh Pods Status", "Manage CLI"]);
});

test("replaces Couldn't read status with a newer status refresh's read after this widget refresh's launch is unloaded", async () => {
  using support = createSupportDirectory();
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  const error = new Error("Worker unloaded");
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);
  using view = createWidgetView();

  await view.render();

  expect(view.rowIds()).toEqual(["device", "couldnt-read-status", "manage-cli"]);

  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  await folderWatch.emit("confirmed-state.json");

  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
});

test("shows a read whose watch event has not arrived when the status refresh request settles", async () => {
  using support = createSupportDirectory();
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  const launch = deferred<void>();
  vi.mocked(launchCommand).mockReturnValue(launch.promise);
  using view = createWidgetView();
  await view.render();
  renderWidgetList.mockClear();

  writeStatusRecord(support.path, createConfirmedStatusRecord("transparency", "on"));
  await act(async () => launch.resolve());

  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
  expect(renderWidgetList).toHaveBeenCalledTimes(1);
});
