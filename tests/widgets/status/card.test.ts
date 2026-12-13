import { expect, test } from "vitest";
import {
  createConfirmedRecord,
  createConfirmedStateStore,
  createUnconfirmedRecord,
} from "../../fixtures/confirmed-state-store";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "the CLI is missing while the store holds confirmed states",
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 30), createConfirmedRecord("on", 30)),
    isCliInstalled: false,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "cli-missing", actions: ["manage-cli"] },
  },
  {
    name: "nothing has been read yet and the status refresh request is pending",
    givenStore: () => createConfirmedStateStore(null, null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "reading-status", actions: [] },
  },
  {
    name: "nothing has been read after the status refresh request settled",
    givenStore: () => createConfirmedStateStore(null, null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "nothing has been read yet and Refresh Pods Status is turned off",
    givenStore: () => createConfirmedStateStore(null, null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "refresh-pods-status-turned-off", actions: ["open-extension-settings"] },
  },
  {
    name: "the latest read found the device Not connected",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("not-connected", 30, "on"),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "the latest read found the device Not connected while Refresh Pods Status is turned off",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30),
        createUnconfirmedRecord("not-connected", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "not-connected", actions: ["open-extension-settings", "open-bluetooth-settings"] },
  },
  {
    name: "Listening Mode has no value and Conversation Awareness is not Supported",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("read-failed", 30),
        createUnconfirmedRecord("not-supported", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "Listening Mode is not Supported and Conversation Awareness has no value",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-supported", 30),
        createUnconfirmedRecord("read-failed", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "neither feature is Supported",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-supported", 30),
        createUnconfirmedRecord("not-supported", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before",
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before while Refresh Pods Status is turned off",
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "no-value-to-show", actions: ["open-extension-settings", "manage-cli"] },
  },
  {
    name: "Listening Mode's read failed with nothing confirmed and Conversation Awareness was never read",
    givenStore: () => createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
])(
  "shows an empty card when $name",
  ({ givenStore, isCliInstalled, isStatusRefreshRequestPending, isRefreshPodsStatusTurnedOff, expected }) => {
    const confirmedStateStore = givenStore();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending,
      store: confirmedStateStore,
      isCliInstalled,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

    expect(card.kind === "empty" ? { state: card.state, actions: card.actions } : card).toEqual(expected);
  },
);
