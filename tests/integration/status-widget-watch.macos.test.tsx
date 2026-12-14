// @vitest-environment happy-dom
/// <reference lib="dom" />
import { launchCommand } from "@raycast/api";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { createConfirmedDeviceStatus } from "../fixtures/device-status";
import { createSupportDirectory } from "../fixtures/support-directory";
import { isCliInstalled } from "@/cli/discovery";
import { recordDeviceStatus } from "@/confirmed-state/write";
import PodsStatusWidget from "@/widgets/status";

vi.mock("@/cli/discovery", () => ({ isCliInstalled: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WATCH_EVENT_TIMEOUT_MILLISECONDS = 2_000;
const POLL_INTERVAL_MILLISECONDS = 20;

function createWidgetView() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  function rowTexts() {
    return Array.from(
      container.querySelectorAll('[data-testid="widget-list-item-subtitle"]'),
      (element) => element.textContent,
    );
  }
  return {
    rowTexts,
    async render() {
      await act(async () => root.render(<PodsStatusWidget />));
    },
    async waitForRowTexts(expectedRowTexts: string[]) {
      const deadline = Date.now() + WATCH_EVENT_TIMEOUT_MILLISECONDS;
      while (Date.now() < deadline && JSON.stringify(rowTexts()) !== JSON.stringify(expectedRowTexts)) {
        await act(() => new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MILLISECONDS)));
      }
      return rowTexts();
    },
    [Symbol.dispose]: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

test.skipIf(process.platform !== "darwin")(
  "a write to the status record makes the mounted Pods Status widget re-read it",
  async () => {
    using support = createSupportDirectory();
    recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("transparency", "on") });
    vi.mocked(isCliInstalled).mockReturnValue(true);
    vi.mocked(launchCommand).mockResolvedValue();
    using view = createWidgetView();

    await view.render();

    expect(view.rowTexts()).toEqual(["AirPods Pro", "Transparency ○", "On ●"]);

    recordDeviceStatus({ status: "fulfilled", value: createConfirmedDeviceStatus("noise-cancellation", "on") });

    expect(await view.waitForRowTexts(["AirPods Pro", "Noise Cancellation ●", "On ●"])).toEqual([
      "AirPods Pro",
      "Noise Cancellation ●",
      "On ●",
    ]);
  },
);
