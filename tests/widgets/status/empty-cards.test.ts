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
    name: "CLI not installed",
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 30), createConfirmedRecord("on", 30)),
    isCliInstalled: false,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "cli-missing",
      rows: [
        { id: "cli-not-installed", emphasis: "warning", actions: ["manage-cli"] },
        { id: "manage-cli", emphasis: "secondary", actions: ["manage-cli"] },
      ],
      actions: ["manage-cli"],
    },
  },
  {
    name: "Reading status…",
    givenStore: () => createConfirmedStateStore(null, null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "reading-status",
      rows: [{ id: "device", emphasis: "secondary", actions: [] }],
      actions: [],
    },
  },
  {
    name: "Refresh Pods Status is turned off",
    givenStore: () => createConfirmedStateStore(null, null),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: {
      state: "refresh-pods-status-turned-off",
      rows: [
        { id: "refresh-pods-status-turned-off", emphasis: "warning", actions: ["open-extension-settings"] },
        { id: "extension-settings", emphasis: "secondary", actions: ["open-extension-settings"] },
      ],
      actions: ["open-extension-settings"],
    },
  },
  {
    name: "Not connected",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30),
        createUnconfirmedRecord("not-connected", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "not-connected",
      rows: [
        { id: "device", emphasis: "primary", actions: ["open-bluetooth-settings", "refresh-pods-status"] },
        { id: "bluetooth-settings", emphasis: "secondary", actions: ["open-bluetooth-settings"] },
      ],
      actions: ["refresh-pods-status", "open-bluetooth-settings"],
    },
  },
  {
    name: "Not connected while Refresh Pods Status is turned off",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30),
        createUnconfirmedRecord("not-connected", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: {
      state: "not-connected",
      rows: [
        { id: "device", emphasis: "primary", actions: ["open-bluetooth-settings", "open-extension-settings"] },
        { id: "bluetooth-settings", emphasis: "secondary", actions: ["open-bluetooth-settings"] },
      ],
      actions: ["open-extension-settings", "open-bluetooth-settings"],
    },
  },
  {
    name: "Multiple devices connected",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("multiple-devices-connected", 30),
        createUnconfirmedRecord("multiple-devices-connected", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "multiple-devices-connected",
      rows: [
        { id: "device", emphasis: "primary", actions: ["open-bluetooth-settings", "refresh-pods-status"] },
        { id: "bluetooth-settings", emphasis: "secondary", actions: ["open-bluetooth-settings"] },
      ],
      actions: ["refresh-pods-status", "open-bluetooth-settings"],
    },
  },
  {
    name: "Multiple devices connected while Refresh Pods Status is turned off",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("multiple-devices-connected", 30),
        createUnconfirmedRecord("multiple-devices-connected", 30),
      ),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: {
      state: "multiple-devices-connected",
      rows: [
        { id: "device", emphasis: "primary", actions: ["open-bluetooth-settings", "open-extension-settings"] },
        { id: "bluetooth-settings", emphasis: "secondary", actions: ["open-bluetooth-settings"] },
      ],
      actions: ["open-extension-settings", "open-bluetooth-settings"],
    },
  },
  {
    name: "Couldn't read status",
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "no-value-to-show",
      rows: [
        { id: "device", emphasis: "secondary", actions: ["open-bluetooth-settings", "refresh-pods-status"] },
        { id: "couldnt-read-status", emphasis: "warning", actions: ["refresh-pods-status", "manage-cli"] },
        { id: "manage-cli", emphasis: "secondary", actions: ["manage-cli"] },
      ],
      actions: ["refresh-pods-status", "manage-cli"],
    },
  },
  {
    name: "Couldn't read status while Refresh Pods Status is turned off",
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), createUnconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isStatusRefreshRequestPending: false,
    isRefreshPodsStatusTurnedOff: true,
    expected: {
      state: "no-value-to-show",
      rows: [
        { id: "device", emphasis: "secondary", actions: ["open-bluetooth-settings", "open-extension-settings"] },
        { id: "couldnt-read-status", emphasis: "warning", actions: ["open-extension-settings", "manage-cli"] },
        { id: "manage-cli", emphasis: "secondary", actions: ["manage-cli"] },
      ],
      actions: ["open-extension-settings", "manage-cli"],
    },
  },
])(
  "the $name card shows its rows in order",
  ({ givenStore, isCliInstalled, isStatusRefreshRequestPending, isRefreshPodsStatusTurnedOff, expected }) => {
    const confirmedStateStore = givenStore();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending,
      store: confirmedStateStore,
      isCliInstalled,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

    expect(
      card.kind === "empty"
        ? {
            state: card.state,
            rows: card.rows.map(({ id, emphasis, actions }) => ({ id, emphasis, actions })),
            actions: card.actions,
          }
        : card,
    ).toEqual(expected);
  },
);

test.each([
  {
    name: "one read found Multiple devices connected and the other Not connected",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("multiple-devices-connected", 30),
        createUnconfirmedRecord("not-connected", 30),
      ),
    expectedState: "not-connected",
  },
  {
    name: "one read found Not connected and the other failed in the same read",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("read-failed", 30, "on"),
      ),
    expectedState: "not-connected",
  },
  {
    name: "one read found Not connected and the other Unavailable in the same read",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 30, "transparency"),
        createUnconfirmedRecord("unavailable", 30, "on"),
      ),
    expectedState: "not-connected",
  },
  {
    name: "Multiple devices connected is newer than Not connected",
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 60),
        createUnconfirmedRecord("multiple-devices-connected", 30),
      ),
    expectedState: "multiple-devices-connected",
  },
  {
    name: "Not connected is newer than the other feature's confirmed read",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 60),
        createUnconfirmedRecord("not-connected", 30, "on"),
      ),
    expectedState: "not-connected",
  },
])("shows the $expectedState card when $name", ({ givenStore, expectedState }) => {
  const confirmedStateStore = givenStore();

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "empty" ? card.state : card).toBe(expectedState);
});

test.each([
  {
    name: "a name from the newer read",
    listeningModeDeviceName: "AirPods Pro",
    conversationAwarenessDeviceName: "AirPods Max",
    expectedDeviceRowText: "AirPods Max",
  },
  {
    name: "no device name",
    listeningModeDeviceName: null,
    conversationAwarenessDeviceName: null,
    expectedDeviceRowText: "Unknown device",
  },
])("the Couldn't read status card's device row shows the device when the store has $name", (scenario) => {
  const confirmedStateStore = createConfirmedStateStore(
    createUnconfirmedRecord<ListeningModes>("read-failed", 60, null, scenario.listeningModeDeviceName),
    createUnconfirmedRecord<ConversationAwarenessState>(
      "read-failed",
      30,
      null,
      scenario.conversationAwarenessDeviceName,
    ),
  );

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "empty" ? card.rows.find((row) => row.id === "device")?.text : card).toBe(
    scenario.expectedDeviceRowText,
  );
});

test.each([
  { name: "Not connected", outcome: "not-connected" as const },
  { name: "Multiple devices connected", outcome: "multiple-devices-connected" as const },
])("the $name card's device row leaves out the stored device name", ({ outcome }) => {
  const confirmedStateStore = createConfirmedStateStore(
    createUnconfirmedRecord<ListeningModes>(outcome, 30, "transparency", "AirPods Pro"),
    createUnconfirmedRecord<ConversationAwarenessState>(outcome, 30, "on", "AirPods Pro"),
  );

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "empty" ? card.rows.map((row) => row.text) : card).not.toContain("AirPods Pro");
});

test("the Couldn't read status warning row's tooltip changes when Refresh Pods Status is turned off", () => {
  const confirmedStateStore = createConfirmedStateStore(
    createUnconfirmedRecord("read-failed", 30),
    createUnconfirmedRecord("read-failed", 30),
  );
  const findWarningRowTooltip = (isRefreshPodsStatusTurnedOff: boolean) => {
    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending: false,
      store: confirmedStateStore,
      isCliInstalled: true,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });
    return card.kind === "empty" ? card.rows.find((row) => row.id === "couldnt-read-status")?.iconTooltip : undefined;
  };

  const tooltipOfferingRefreshPodsStatus = findWarningRowTooltip(false);
  const tooltipOfferingExtensionSettings = findWarningRowTooltip(true);

  expect(tooltipOfferingRefreshPodsStatus).toEqual(expect.any(String));
  expect(tooltipOfferingExtensionSettings).toEqual(expect.any(String));
  expect(tooltipOfferingExtensionSettings).not.toBe(tooltipOfferingRefreshPodsStatus);
});
