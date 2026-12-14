import { expect, test } from "vitest";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { createConfirmedFeature, createStatusRecord, createUnconfirmedFeature } from "../../fixtures/status-record";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "CLI not installed",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("transparency"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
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
    givenStatusRecord: () => null,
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
    givenStatusRecord: () => null,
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
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "not-connected" }),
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
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "not-connected" }),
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
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "multiple-devices-connected" }),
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
    givenStatusRecord: () => createStatusRecord({ connectionOutcome: "multiple-devices-connected" }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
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
  ({ givenStatusRecord, isCliInstalled, isStatusRefreshRequestPending, isRefreshPodsStatusTurnedOff, expected }) => {
    const statusRecord = givenStatusRecord();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending,
      statusRecord,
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
  { name: "a device name", deviceName: "AirPods Max", expectedDeviceRowText: "AirPods Max" },
  { name: "no device name", deviceName: null, expectedDeviceRowText: "Unknown device" },
])(
  "the Couldn't read status card's device row shows the device when the status record has $name",
  ({ deviceName, expectedDeviceRowText }) => {
    const statusRecord = createStatusRecord({
      deviceName,
      listeningMode: createUnconfirmedFeature("read-failed"),
      conversationAwareness: createUnconfirmedFeature("read-failed"),
    });

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending: false,
      statusRecord,
      isCliInstalled: true,
      isRefreshPodsStatusTurnedOff: false,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

    expect(card.kind === "empty" ? card.rows.find((row) => row.id === "device")?.text : card).toBe(
      expectedDeviceRowText,
    );
  },
);

test.each([
  { name: "Not connected", connectionOutcome: "not-connected" as const },
  { name: "Multiple devices connected", connectionOutcome: "multiple-devices-connected" as const },
])("the $name card's device row leaves out the stored device name", ({ connectionOutcome }) => {
  const statusRecord = createStatusRecord({ deviceName: "AirPods Pro", connectionOutcome });

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    statusRecord,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "empty" ? card.rows.map((row) => row.text) : card).not.toContain("AirPods Pro");
});

test("the Couldn't read status warning row's tooltip changes when Refresh Pods Status is turned off", () => {
  const statusRecord = createStatusRecord({
    listeningMode: createUnconfirmedFeature("read-failed"),
    conversationAwareness: createUnconfirmedFeature("read-failed"),
  });
  const findWarningRowTooltip = (isRefreshPodsStatusTurnedOff: boolean) => {
    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending: false,
      statusRecord,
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
