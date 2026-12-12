// @vitest-environment happy-dom
/// <reference lib="dom" />
import { type FSWatcher, watch, writeFileSync } from "fs";
import { join } from "path";
import { launchCommand, openExtensionPreferences } from "@raycast/api";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { deferred } from "../../fixtures/deferred";
import { createSupportDirectory } from "../../fixtures/support-directory";
import type { ConfirmedStateStore } from "@/confirmed-state/format";
import type * as RaycastApi from "@raycast/api";
import type * as Fs from "fs";
import { isCliInstalled } from "@/cli/discovery";
import PodsStatusWidget from "@/widgets/status";

vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  return { ...actual, watch: vi.fn() };
});

vi.mock("@/cli/discovery", () => ({ isCliInstalled: vi.fn() }));

// Raycast receives a render only when the elements under the card's Widget.List change, so each call is a render
// Raycast would receive.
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

function writeStore(supportPath: string, store: ConfirmedStateStore) {
  writeFileSync(join(supportPath, "confirmed-state.json"), JSON.stringify({ formatVersion: 1, ...store }));
}

function confirmedStore(
  listeningMode: "transparency" | "noise-cancellation",
  conversationAwareness: "on" | "off",
  confirmedAt = AN_HOUR_AGO_EPOCH_MILLISECONDS,
) {
  return {
    listeningMode: {
      lastConfirmed: { state: listeningMode, confirmedAtEpochMilliseconds: confirmedAt },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: confirmedAt,
    },
    conversationAwareness: {
      lastConfirmed: { state: conversationAwareness, confirmedAtEpochMilliseconds: confirmedAt },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: confirmedAt,
    },
  } satisfies ConfirmedStateStore;
}

/**
 * Replaces `fs.watch` with a watcher the test triggers by file name. `beforeWatchStarts` runs as the widget
 * starts its watch, before any event can reach it.
 */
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

// Renders the Pods Status widget into a detached container. `using` unmounts it and removes the container.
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

test("shows the store on its first render with isLoading false, then launches Refresh Pods Status", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  using view = createWidgetView();
  const launch = deferred<void>();
  const rowTextsAtLaunch: Array<Array<string | null>> = [];
  vi.mocked(launchCommand).mockImplementation(() => {
    rowTextsAtLaunch.push(view.rowTexts());
    return launch.promise;
  });

  // When
  await view.render();

  // Then
  expect(view.isLoading()).toBe("false");
  expect(view.layout()).toBe("rows");
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
  expect(rowTextsAtLaunch).toEqual([["AirPods Pro", "Transparency ○", "On ●"]]);

  // When
  await act(async () => launch.resolve());

  // Then
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);
});

test("re-reads the store when a watch event names its file, and not for another file", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  writeStore(support.path, confirmedStore("noise-cancellation", "off"));

  // When
  await folderWatch.emit("subtitle-metadata.json");

  // Then
  expect(vi.mocked(watch).mock.calls[0]?.[0]).toBe(support.path);
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);

  // When
  await folderWatch.emit("confirmed-state.json");

  // Then
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "Off ○̸"]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);
});

test("renders the card again only when a store write changes what it shows", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  const rendersBeforeWrites = renderWidgetList.mock.calls.length;
  writeStore(support.path, confirmedStore("transparency", "on", Date.now()));

  // When
  await folderWatch.emit("confirmed-state.json");
  await folderWatch.emit("confirmed-state.json");

  // Then
  expect(renderWidgetList.mock.calls.length - rendersBeforeWrites).toBe(0);

  // When
  writeStore(support.path, confirmedStore("noise-cancellation", "on", Date.now()));
  await folderWatch.emit("confirmed-state.json");

  // Then
  expect(renderWidgetList.mock.calls.length - rendersBeforeWrites).toBe(1);
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "On ●"]);
});

test("shows a store written between the first render's read and the start of the watch", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  stubFolderWatch(() => writeStore(support.path, confirmedStore("noise-cancellation", "off")));
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();

  // When
  await view.render();

  // Then
  expect(view.rowTexts()).toEqual(["AirPods Pro", "Noise Cancellation ●", "Off ○̸"]);
});

test("closes the folder watch when the widget refresh ends", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  const folderWatch = stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();

  // When
  view.unmount();

  // Then
  expect(folderWatch.close).toHaveBeenCalledTimes(1);
});

test("offers Open Extension Settings and shows the clock on each feature row after this widget refresh finds Refresh Pods Status turned off", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  const error = new Error("No enabled command: raulg/pods-control/pods-status");
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);
  vi.mocked(openExtensionPreferences).mockResolvedValue();
  using view = createWidgetView();

  // When
  await view.render();

  // Then
  expect(view.cardActions()).toEqual([
    "Cycle Listening Mode",
    "Toggle Conversation Awareness",
    "Open Extension Settings",
    "Open Bluetooth Settings",
  ]);
  expect(view.rowClockCounts()).toEqual([0, 1, 1]);
  expect(vi.mocked(launchCommand).mock.calls).toEqual([[{ name: "pods-status", type: "background" }]]);

  // When
  await view.clickCardAction("Open Extension Settings");

  // Then
  expect(openExtensionPreferences).toHaveBeenCalledTimes(1);
});

test("a card action launches its control command user-initiated", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(true);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();
  await view.render();
  vi.mocked(launchCommand).mockClear();

  // When
  await view.clickCardAction("Toggle Conversation Awareness");

  // Then
  expect(vi.mocked(launchCommand).mock.calls).toEqual([
    [{ name: "toggle-conversation-awareness", type: "userInitiated" }],
  ]);
});

test("shows the CLI not installed card as rows offering Manage CLI when the CLI is missing", async () => {
  // Given
  using support = createSupportDirectory();
  writeStore(support.path, confirmedStore("transparency", "on"));
  stubFolderWatch();
  vi.mocked(isCliInstalled).mockReturnValue(false);
  vi.mocked(launchCommand).mockResolvedValue();
  using view = createWidgetView();

  // When
  await view.render();

  // Then
  expect(view.layout()).toBe("rows");
  expect(view.rowIds()).toEqual(["cli-not-installed", "manage-cli"]);
  expect(view.rowTextColor("cli-not-installed")).toBe("raycast-orange");
  expect(view.cardActions()).toEqual(["Manage CLI"]);
});
