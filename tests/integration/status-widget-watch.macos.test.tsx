// @vitest-environment happy-dom
/// <reference lib="dom" />
import { launchCommand } from "@raycast/api";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { createSupportDirectory } from "../fixtures/support-directory";
import { isCliInstalled } from "@/cli/discovery";
import { recordFeatureReads } from "@/confirmed-state/write";
import PodsStatusWidget from "@/widgets/status";

vi.mock("@/cli/discovery", () => ({ isCliInstalled: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WATCH_EVENT_TIMEOUT_MILLISECONDS = 2_000;
const POLL_INTERVAL_MILLISECONDS = 20;

// Renders the Pods Status widget into a detached container. `using` unmounts it and removes the container.
function createWidgetView() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  function statValues() {
    return Array.from(
      container.querySelectorAll('[data-testid="widget-stats-item-value"]'),
      (element) => element.textContent,
    );
  }
  return {
    statValues,
    async render() {
      await act(async () => root.render(<PodsStatusWidget />));
    },
    /** Lets real `fs.watch` events reach the view until it shows the expected values or the timeout passes. */
    async waitForStatValues(expectedValues: string[]) {
      const deadline = Date.now() + WATCH_EVENT_TIMEOUT_MILLISECONDS;
      while (Date.now() < deadline && JSON.stringify(statValues()) !== JSON.stringify(expectedValues)) {
        await act(() => new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MILLISECONDS)));
      }
      return statValues();
    },
    [Symbol.dispose]: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

// fs.watch events differ between platforms, and Raycast runs only on macOS.
test.skipIf(process.platform !== "darwin")(
  "a write to the confirmed-state store makes the mounted Pods Status widget re-read it",
  async () => {
    // Given
    using support = createSupportDirectory();
    recordFeatureReads({
      listeningMode: { status: "fulfilled", value: { state: "transparency", deviceName: "AirPods Pro" } },
      conversationAwareness: { status: "fulfilled", value: { state: "on", deviceName: "AirPods Pro" } },
    });
    vi.mocked(isCliInstalled).mockReturnValue(true);
    vi.mocked(launchCommand).mockResolvedValue();
    using view = createWidgetView();

    // When
    await view.render();

    // Then
    expect(view.statValues()).toEqual(["Transparency ○", "On ●"]);

    // When
    recordFeatureReads({
      listeningMode: { status: "fulfilled", value: { state: "noise-cancellation", deviceName: "AirPods Pro" } },
    });

    // Then
    expect(await view.waitForStatValues(["Noise Cancellation ●", "On ●"])).toEqual(["Noise Cancellation ●", "On ●"]);
  },
);
