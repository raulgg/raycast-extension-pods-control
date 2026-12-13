import { expect, test } from "vitest";
import {
  createConfirmedRecord,
  createConfirmedStateStore,
  createUnconfirmedRecord,
} from "../../fixtures/confirmed-state-store";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "Listening Mode's read finished last",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 10, "AirPods Pro"),
        createConfirmedRecord("on", 60, "Beats Fit Pro"),
      ),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "Conversation Awareness's read finished last",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 60, "AirPods Pro"),
        createConfirmedRecord("on", 10, "Beats Fit Pro"),
      ),
    expectedDeviceRowText: "Beats Fit Pro",
  },
  {
    name: "both reads finished at the same time",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 30, "AirPods Pro"),
        createConfirmedRecord("on", 30, "Beats Fit Pro"),
      ),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "the newer read has no device name",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 60, "AirPods Pro"),
        createConfirmedRecord("on", 10, null),
      ),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "only one feature has been read",
    givenStore: () => createConfirmedStateStore(null, createConfirmedRecord("on", 30, "Beats Fit Pro")),
    expectedDeviceRowText: "Beats Fit Pro",
  },
  {
    name: "neither read has a device name",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord<ListeningModes>("unavailable", 30, null, null),
        createUnconfirmedRecord<ConversationAwarenessState>("read-failed", 30, "on", null),
      ),
    expectedDeviceRowText: "Unknown device",
  },
])("names the device in the device row when $name", ({ givenStore, expectedDeviceRowText }) => {
  const confirmedStateStore = givenStore();

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "rows" ? card.deviceRow.text : card).toBe(expectedDeviceRowText);
});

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
  const confirmedStateStore = createConfirmedStateStore(
    createConfirmedRecord("transparency", 60, scenario.deviceName),
    createConfirmedRecord("on", 60, scenario.deviceName),
  );

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: scenario.isRefreshPodsStatusTurnedOff,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "rows" ? { text: card.deviceRow.text, actions: card.deviceRow.actions } : card).toEqual(
    scenario.expected,
  );
});
