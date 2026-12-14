import { expect, test } from "vitest";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { createStatusRecord } from "../../fixtures/status-record";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "a device name",
    deviceName: "AirPods Pro",
    isRefreshPodsStatusTurnedOff: false,
    expected: { text: "AirPods Pro", actions: ["open-bluetooth-settings", "refresh-pods-status"] },
  },
  {
    name: "Unknown device",
    deviceName: null,
    isRefreshPodsStatusTurnedOff: false,
    expected: { text: "Unknown device", actions: ["open-bluetooth-settings", "refresh-pods-status"] },
  },
  {
    name: "a device name while Refresh Pods Status is turned off",
    deviceName: "AirPods Pro",
    isRefreshPodsStatusTurnedOff: true,
    expected: { text: "AirPods Pro", actions: ["open-bluetooth-settings", "open-extension-settings"] },
  },
])("the device row showing $name offers Open Bluetooth Settings first", (scenario) => {
  const statusRecord = createStatusRecord({ deviceName: scenario.deviceName });

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    statusRecord,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: scenario.isRefreshPodsStatusTurnedOff,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "rows" ? { text: card.deviceRow.text, actions: card.deviceRow.actions } : card).toEqual(
    scenario.expected,
  );
});
