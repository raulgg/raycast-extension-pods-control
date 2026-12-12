import { expect, test } from "vitest";
import {
  NOW_EPOCH_MILLISECONDS,
  createConfirmedRecord,
  createStore,
  createUnconfirmedRecord,
} from "../../fixtures/feature-records";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "the CLI is missing while the store holds confirmed states",
    givenStore: () => createStore(createConfirmedRecord("transparency", 30), createConfirmedRecord("on", 30)),
    isCliInstalled: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "cli-missing", actions: ["manage-cli"] },
  },
  {
    name: "nothing has been read yet",
    givenStore: () => createStore(null, null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-read-yet", actions: [] },
  },
  {
    name: "nothing has been read yet and Refresh Pods Status is turned off",
    givenStore: () => createStore(null, null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "refresh-pods-status-turned-off", actions: ["open-extension-settings"] },
  },
  {
    name: "the latest read found the device Not connected",
    givenStore: () =>
      createStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("not-connected", 30, "on"),
      ),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "the latest read found the device Not connected while Refresh Pods Status is turned off",
    givenStore: () =>
      createStore(createUnconfirmedRecord("not-connected", 30), createUnconfirmedRecord("not-connected", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "not-connected", actions: ["open-extension-settings", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Multiple devices connected and the other Not connected",
    givenStore: () =>
      createStore(
        createUnconfirmedRecord("multiple-devices-connected", 30),
        createUnconfirmedRecord("not-connected", 30),
      ),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Not connected and the other failed in the same read",
    givenStore: () =>
      createStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("read-failed", 30, "on"),
      ),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Not connected and the other Unavailable in the same read",
    givenStore: () =>
      createStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("unavailable", 30, "on"),
      ),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "Multiple devices connected is newer than Not connected",
    givenStore: () =>
      createStore(
        createUnconfirmedRecord("not-connected", 60),
        createUnconfirmedRecord("multiple-devices-connected", 30),
      ),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "multiple-devices-connected",
      actions: ["refresh-pods-status", "open-bluetooth-settings"],
    },
  },
  {
    name: "Not connected is newer than the other feature's confirmed read",
    givenStore: () =>
      createStore(createConfirmedRecord("transparency", 60), createUnconfirmedRecord("not-connected", 30, "on")),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "Listening Mode has no value and Conversation Awareness is not Supported",
    givenStore: () =>
      createStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("not-supported", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "Listening Mode is not Supported and Conversation Awareness has no value",
    givenStore: () =>
      createStore(createUnconfirmedRecord("not-supported", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "neither feature is Supported",
    givenStore: () =>
      createStore(createUnconfirmedRecord("not-supported", 30), createUnconfirmedRecord("not-supported", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before",
    givenStore: () =>
      createStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before while Refresh Pods Status is turned off",
    givenStore: () =>
      createStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "no-value-to-show", actions: ["open-extension-settings", "manage-cli"] },
  },
  {
    name: "Listening Mode's read failed with nothing confirmed and Conversation Awareness was never read",
    givenStore: () => createStore(createUnconfirmedRecord("read-failed", 30), null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
])("shows an empty card when $name", ({ givenStore, isCliInstalled, isRefreshPodsStatusTurnedOff, expected }) => {
  // Given
  const confirmedStateStore = givenStore();

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled,
    isRefreshPodsStatusTurnedOff,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "empty" ? { state: card.state, actions: card.actions } : card).toEqual(expected);
});
