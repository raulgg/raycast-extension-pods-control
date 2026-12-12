import { launchCommand } from "@raycast/api";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import type { ConfirmedStateStore } from "@/confirmed-state/format";
import { requestStatusRefreshForWidgetRefresh } from "@/widgets/status/status-refresh-request";

function createStoreWithLatestReadFinishedAt(latestReadFinishedAtEpochMilliseconds: number): ConfirmedStateStore {
  return {
    listeningMode: {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: NOW_EPOCH_MILLISECONDS - 600_000 },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: NOW_EPOCH_MILLISECONDS - 600_000,
    },
    conversationAwareness: {
      lastConfirmed: { state: "on", confirmedAtEpochMilliseconds: latestReadFinishedAtEpochMilliseconds },
      latestReadOutcome: null,
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds,
    },
  };
}

test.each([
  {
    name: "nothing has been read yet",
    givenStore: (): ConfirmedStateStore => ({ listeningMode: null, conversationAwareness: null }),
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedRequestOutcome: "finished",
  },
  {
    name: "the latest read finished 10 s ago",
    givenStore: () => createStoreWithLatestReadFinishedAt(NOW_EPOCH_MILLISECONDS - 10_000),
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedRequestOutcome: "finished",
  },
  {
    name: "the latest read finished 9.999 s ago",
    givenStore: () => createStoreWithLatestReadFinishedAt(NOW_EPOCH_MILLISECONDS - 9_999),
    expectedLaunches: [],
    expectedRequestOutcome: "skipped-after-recent-read",
  },
])(
  "a widget refresh's status refresh request when $name",
  async ({ givenStore, expectedLaunches, expectedRequestOutcome }) => {
    // Given
    const store = givenStore();
    vi.mocked(launchCommand).mockResolvedValue();

    // When
    const requestOutcome = await requestStatusRefreshForWidgetRefresh(store, NOW_EPOCH_MILLISECONDS);

    // Then
    expect(vi.mocked(launchCommand).mock.calls).toEqual(expectedLaunches);
    expect(requestOutcome).toBe(expectedRequestOutcome);
  },
);

test.each([
  {
    name: "Refresh Pods Status is turned off",
    error: new Error("No enabled command: raulg/pods-control/pods-status"),
    expectedRequestOutcome: "refresh-pods-status-turned-off",
  },
  {
    name: "a newer launch stops this one",
    error: new Error("Worker unloaded"),
    expectedRequestOutcome: "failed",
  },
])("a widget refresh logs a rejected launch when $name", async ({ error, expectedRequestOutcome }) => {
  // Given
  const store: ConfirmedStateStore = { listeningMode: null, conversationAwareness: null };
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);

  // When
  const requestOutcome = await requestStatusRefreshForWidgetRefresh(store, NOW_EPOCH_MILLISECONDS);

  // Then
  expect(requestOutcome).toBe(expectedRequestOutcome);
});
