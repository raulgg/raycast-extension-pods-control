import { launchCommand } from "@raycast/api";
import { expect, test, vi } from "vitest";
import { expectConsoleError } from "../../console";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { createStatusRecord } from "../../fixtures/status-record";
import { requestStatusRefreshForWidgetRefresh } from "@/widgets/status/status-refresh-request";

test.each([
  {
    name: "nothing has been read yet",
    givenStatusRecord: () => null,
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedRequestOutcome: "accepted",
  },
  {
    name: "the latest read finished 10 s ago",
    givenStatusRecord: () => createStatusRecord({ readFinishedSecondsAgo: 10 }),
    expectedLaunches: [[{ name: "pods-status", type: "background" }]],
    expectedRequestOutcome: "accepted",
  },
  {
    name: "the latest read finished 9.999 s ago",
    givenStatusRecord: () => createStatusRecord({ readFinishedSecondsAgo: 9.999 }),
    expectedLaunches: [],
    expectedRequestOutcome: "skipped-after-recent-read",
  },
])(
  "a widget refresh's status refresh request when $name",
  async ({ givenStatusRecord, expectedLaunches, expectedRequestOutcome }) => {
    const statusRecord = givenStatusRecord();
    vi.mocked(launchCommand).mockResolvedValue();

    const requestOutcome = await requestStatusRefreshForWidgetRefresh(statusRecord, NOW_EPOCH_MILLISECONDS);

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
  vi.mocked(launchCommand).mockRejectedValue(error);
  expectConsoleError("Failed to launch Refresh Pods Status for a widget refresh", error);

  const requestOutcome = await requestStatusRefreshForWidgetRefresh(null, NOW_EPOCH_MILLISECONDS);

  expect(requestOutcome).toBe(expectedRequestOutcome);
});
