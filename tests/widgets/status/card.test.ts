import { expect, test } from "vitest";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { createConfirmedFeature, createStatusRecord, createUnconfirmedFeature } from "../../fixtures/status-record";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "the CLI is missing while the status record holds confirmed states",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("transparency"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
    isCliInstalled: false,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "cli-missing", actions: ["manage-cli"] },
  },
  {
    name: "nothing has been read yet and the status refresh request is pending",
    givenStatusRecord: () => null,
    isCliInstalled: true,
    isStatusRefreshRequestPending: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "reading-status", actions: [] },
  },
  {
    name: "nothing has been read after the status refresh request settled",
    givenStatusRecord: () => null,
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "nothing has been read yet and Refresh Pods Status is turned off",
    givenStatusRecord: () => null,
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "refresh-pods-status-turned-off", actions: ["open-extension-settings"] },
  },
  {
    name: "the latest read found the device Not connected",
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "not-connected" }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "the latest read found the device Not connected while Refresh Pods Status is turned off",
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "not-connected" }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "not-connected", actions: ["open-extension-settings", "open-bluetooth-settings"] },
  },
  {
    name: "Listening Mode has no value and Conversation Awareness is not Supported",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createUnconfirmedFeature("not-supported"),
      }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "Listening Mode is not Supported and Conversation Awareness has no value",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("not-supported"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "neither feature is Supported",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("not-supported"),
        conversationAwareness: createUnconfirmedFeature("not-supported"),
      }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before while Refresh Pods Status is turned off",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "no-value-to-show", actions: ["open-extension-settings", "manage-cli"] },
  },
])(
  "shows an empty card when $name",
  ({ givenStatusRecord, isCliInstalled, isStatusRefreshRequestPending, isRefreshPodsStatusTurnedOff, expected }) => {
    const statusRecord = givenStatusRecord();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending,
      statusRecord,
      isCliInstalled,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

    expect(card.kind === "empty" ? { state: card.state, actions: card.actions } : card).toEqual(expected);
  },
);
