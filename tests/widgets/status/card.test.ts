import { expect, test, vi } from "vitest";
import type { ConfirmedStateStore, FeatureRecord, ReadOutcome } from "@/confirmed-state/read";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

// 2025-12-11 14:32:00 UTC
const NOW_EPOCH_MILLISECONDS = 1_765_463_520_000;

function secondsAgo(seconds: number): number {
  return NOW_EPOCH_MILLISECONDS - seconds * 1000;
}

function confirmedRecord<State>(
  state: State,
  readFinishedSecondsAgo: number,
  deviceName: string | null = "AirPods Pro",
): FeatureRecord<State> {
  return {
    lastConfirmed: { state, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo) },
    latestReadOutcome: null,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo),
  };
}

function unconfirmedRecord<State>(
  outcome: ReadOutcome,
  readFinishedSecondsAgo: number,
  lastConfirmedState: State | null = null,
  deviceName: string | null = "AirPods Pro",
): FeatureRecord<State> {
  return {
    lastConfirmed:
      lastConfirmedState === null
        ? null
        : { state: lastConfirmedState, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo + 300) },
    latestReadOutcome: outcome,
    deviceName,
    latestReadFinishedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo),
  };
}

function store(
  listeningMode: FeatureRecord<ListeningModes> | null,
  conversationAwareness: FeatureRecord<ConversationAwarenessState> | null,
): ConfirmedStateStore {
  return { listeningMode, conversationAwareness };
}

test.each([
  {
    name: "the CLI is missing while the store holds confirmed states",
    givenStore: () => store(confirmedRecord("transparency", 30), confirmedRecord("on", 30)),
    isCliInstalled: false,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "cli-missing", actions: ["manage-cli"] },
  },
  {
    name: "nothing has been read yet",
    givenStore: () => store(null, null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-read-yet", actions: [] },
  },
  {
    name: "nothing has been read yet and Refresh Pods Status is turned off",
    givenStore: () => store(null, null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "refresh-pods-status-turned-off", actions: ["open-extension-settings"] },
  },
  {
    name: "the latest read found the device Not connected",
    givenStore: () =>
      store(unconfirmedRecord("not-connected", 30, "transparency"), unconfirmedRecord("not-connected", 30, "on")),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "the latest read found the device Not connected while Refresh Pods Status is turned off",
    givenStore: () => store(unconfirmedRecord("not-connected", 30), unconfirmedRecord("not-connected", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "not-connected", actions: ["open-extension-settings", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Multiple devices connected and the other Not connected",
    givenStore: () =>
      store(unconfirmedRecord("multiple-devices-connected", 30), unconfirmedRecord("not-connected", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Not connected and the other failed in the same read",
    givenStore: () =>
      store(unconfirmedRecord("not-connected", 30, "transparency"), unconfirmedRecord("read-failed", 30, "on")),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "one read found Not connected and the other Unavailable in the same read",
    givenStore: () =>
      store(unconfirmedRecord("not-connected", 30, "transparency"), unconfirmedRecord("unavailable", 30, "on")),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "Multiple devices connected is newer than Not connected",
    givenStore: () =>
      store(unconfirmedRecord("not-connected", 60), unconfirmedRecord("multiple-devices-connected", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "multiple-devices-connected",
      actions: ["refresh-pods-status", "open-bluetooth-settings"],
    },
  },
  {
    name: "Not connected is newer than the other feature's confirmed read",
    givenStore: () => store(confirmedRecord("transparency", 60), unconfirmedRecord("not-connected", 30, "on")),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "not-connected", actions: ["refresh-pods-status", "open-bluetooth-settings"] },
  },
  {
    name: "Listening Mode has no value and Conversation Awareness is not Supported",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("not-supported", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "Listening Mode is not Supported and Conversation Awareness has no value",
    givenStore: () => store(unconfirmedRecord("not-supported", 30), unconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "neither feature is Supported",
    givenStore: () => store(unconfirmedRecord("not-supported", 30), unconfirmedRecord("not-supported", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: { state: "no-value-to-show", actions: ["refresh-pods-status", "manage-cli"] },
  },
  {
    name: "both reads failed with nothing confirmed before while Refresh Pods Status is turned off",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: true,
    expected: { state: "no-value-to-show", actions: ["open-extension-settings", "manage-cli"] },
  },
  {
    name: "Listening Mode's read failed with nothing confirmed and Conversation Awareness was never read",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), null),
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

test.each([
  {
    name: "CLI not installed",
    givenStore: () => store(confirmedRecord("transparency", 30), confirmedRecord("on", 30)),
    isCliInstalled: false,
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
    givenStore: () => store(null, null),
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    expected: {
      state: "not-read-yet",
      rows: [{ id: "device", emphasis: "secondary", actions: [] }],
      actions: [],
    },
  },
  {
    name: "Refresh Pods Status is turned off",
    givenStore: () => store(null, null),
    isCliInstalled: true,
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
    givenStore: () => store(unconfirmedRecord("not-connected", 30), unconfirmedRecord("not-connected", 30)),
    isCliInstalled: true,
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
    givenStore: () => store(unconfirmedRecord("not-connected", 30), unconfirmedRecord("not-connected", 30)),
    isCliInstalled: true,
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
      store(unconfirmedRecord("multiple-devices-connected", 30), unconfirmedRecord("multiple-devices-connected", 30)),
    isCliInstalled: true,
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
      store(unconfirmedRecord("multiple-devices-connected", 30), unconfirmedRecord("multiple-devices-connected", 30)),
    isCliInstalled: true,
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
    givenStore: () => store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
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
    givenStore: () => store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("read-failed", 30)),
    isCliInstalled: true,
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
  ({ givenStore, isCliInstalled, isRefreshPodsStatusTurnedOff, expected }) => {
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
  // Given
  const confirmedStateStore = store(
    unconfirmedRecord<ListeningModes>("read-failed", 60, null, scenario.listeningModeDeviceName),
    unconfirmedRecord<ConversationAwarenessState>("read-failed", 30, null, scenario.conversationAwarenessDeviceName),
  );

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "empty" ? card.rows.find((row) => row.id === "device")?.text : card).toBe(
    scenario.expectedDeviceRowText,
  );
});

test.each([
  { name: "Not connected", outcome: "not-connected" as const },
  { name: "Multiple devices connected", outcome: "multiple-devices-connected" as const },
])("the $name card's device row leaves out the stored device name", ({ outcome }) => {
  // Given
  const confirmedStateStore = store(
    unconfirmedRecord<ListeningModes>(outcome, 30, "transparency", "AirPods Pro"),
    unconfirmedRecord<ConversationAwarenessState>(outcome, 30, "on", "AirPods Pro"),
  );

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "empty" ? card.rows.map((row) => row.text) : card).not.toContain("AirPods Pro");
});

test("the Couldn't read status warning row's tooltip changes when Refresh Pods Status is turned off", () => {
  // Given
  const confirmedStateStore = store(unconfirmedRecord("read-failed", 30), unconfirmedRecord("read-failed", 30));
  const findWarningRowTooltip = (isRefreshPodsStatusTurnedOff: boolean) => {
    const card = mapConfirmedStateToCard({
      store: confirmedStateStore,
      isCliInstalled: true,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });
    return card.kind === "empty" ? card.rows.find((row) => row.id === "couldnt-read-status")?.iconTooltip : undefined;
  };

  // When
  const tooltipOfferingRefreshPodsStatus = findWarningRowTooltip(false);
  const tooltipOfferingExtensionSettings = findWarningRowTooltip(true);

  // Then
  expect(tooltipOfferingRefreshPodsStatus).toEqual(expect.any(String));
  expect(tooltipOfferingExtensionSettings).toEqual(expect.any(String));
  expect(tooltipOfferingExtensionSettings).not.toBe(tooltipOfferingRefreshPodsStatus);
});

test.each([
  {
    name: "both features were confirmed by their latest reads",
    givenStore: () => store(confirmedRecord("noise-cancellation", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Noise Cancellation ●",
        hasClock: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "refresh-pods-status",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Listening Mode's latest read failed after a confirmed state",
    givenStore: () => store(unconfirmedRecord("read-failed", 30, "transparency"), confirmedRecord("off", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: true,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        text: "Off ○̸",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "refresh-pods-status",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Listening Mode's latest read failed with nothing confirmed before",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "—", hasClock: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is Unavailable and Conversation Awareness was confirmed",
    givenStore: () => store(unconfirmedRecord("unavailable", 30, "transparency"), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness is Unavailable after a confirmed state",
    givenStore: () => store(confirmedRecord("adaptive", 30), unconfirmedRecord("unavailable", 30, "on")),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Adaptive ◑",
        hasClock: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "both features are Unavailable",
    givenStore: () =>
      store(unconfirmedRecord("unavailable", 30, "transparency"), unconfirmedRecord("unavailable", 30, "on")),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness is not Supported",
    givenStore: () => store(confirmedRecord("transparency", 30), unconfirmedRecord("not-supported", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is Unavailable and Conversation Awareness is not Supported",
    givenStore: () => store(unconfirmedRecord("unavailable", 30), unconfirmedRecord("not-supported", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is not Supported",
    givenStore: () => store(unconfirmedRecord("not-supported", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["toggle-conversation-awareness", "refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is not Supported and Conversation Awareness is Unavailable",
    givenStore: () => store(unconfirmedRecord("not-supported", 30), unconfirmedRecord("unavailable", 30, "on")),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness was never read",
    givenStore: () => store(confirmedRecord("off", 30), null),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Off ○̸",
        hasClock: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      { id: "conversation-awareness", text: "—", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Not connected is older than the other feature's confirmed read",
    givenStore: () => store(unconfirmedRecord("not-connected", 60, "transparency"), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: true,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "refresh-pods-status",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Multiple devices connected with nothing confirmed is older than the other feature's confirmed read",
    givenStore: () => store(unconfirmedRecord("multiple-devices-connected", 60), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "—", hasClock: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness", "open-bluetooth-settings"],
  },
  {
    name: "Refresh Pods Status is turned off and the latest read finished 9.999 s ago",
    givenStore: () => store(confirmedRecord("transparency", 9.999), confirmedRecord("on", 9.999)),
    isRefreshPodsStatusTurnedOff: true,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: false,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "open-extension-settings",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Refresh Pods Status is turned off and the latest read finished 10 s ago",
    givenStore: () => store(confirmedRecord("transparency", 10), confirmedRecord("on", 10)),
    isRefreshPodsStatusTurnedOff: true,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: true,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: true,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "open-extension-settings",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Refresh Pods Status is turned off and only the other feature's read finished less than 10 s ago",
    givenStore: () => store(confirmedRecord("transparency", 60), confirmedRecord("on", 5)),
    isRefreshPodsStatusTurnedOff: true,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: false,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        text: "On ●",
        hasClock: false,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: [
      "cycle-listening-mode",
      "toggle-conversation-awareness",
      "open-extension-settings",
      "open-bluetooth-settings",
    ],
  },
  {
    name: "Refresh Pods Status is turned off and a feature row has no value",
    givenStore: () => store(confirmedRecord("transparency", 60), unconfirmedRecord("read-failed", 60)),
    isRefreshPodsStatusTurnedOff: true,
    expectedFeatureRows: [
      {
        id: "listening-mode",
        text: "Transparency ○",
        hasClock: true,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      { id: "conversation-awareness", text: "—", hasClock: false, actions: ["open-extension-settings"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "open-extension-settings", "open-bluetooth-settings"],
  },
])(
  "shows each feature row when $name",
  ({ givenStore, isRefreshPodsStatusTurnedOff, expectedFeatureRows, expectedCardActions }) => {
    // Given
    const confirmedStateStore = givenStore();

    // When
    const card = mapConfirmedStateToCard({
      store: confirmedStateStore,
      isCliInstalled: true,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

    // Then
    expect(card.kind).toBe("rows");
    if (card.kind !== "rows") return;
    expect(
      card.featureRows.map(({ id, text, clockTooltip, actions }) => ({
        id,
        text,
        hasClock: clockTooltip !== null,
        actions,
      })),
    ).toEqual(expectedFeatureRows);
    expect(card.actions).toEqual(expectedCardActions);
  },
);

test.each([
  {
    name: "Listening Mode's read finished last",
    givenStore: () =>
      store(confirmedRecord("transparency", 10, "AirPods Pro"), confirmedRecord("on", 60, "Beats Fit Pro")),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "Conversation Awareness's read finished last",
    givenStore: () =>
      store(confirmedRecord("transparency", 60, "AirPods Pro"), confirmedRecord("on", 10, "Beats Fit Pro")),
    expectedDeviceRowText: "Beats Fit Pro",
  },
  {
    name: "both reads finished at the same time",
    givenStore: () =>
      store(confirmedRecord("transparency", 30, "AirPods Pro"), confirmedRecord("on", 30, "Beats Fit Pro")),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "the newer read has no device name",
    givenStore: () => store(confirmedRecord("transparency", 60, "AirPods Pro"), confirmedRecord("on", 10, null)),
    expectedDeviceRowText: "AirPods Pro",
  },
  {
    name: "only one feature has been read",
    givenStore: () => store(null, confirmedRecord("on", 30, "Beats Fit Pro")),
    expectedDeviceRowText: "Beats Fit Pro",
  },
  {
    name: "neither read has a device name",
    givenStore: () =>
      store(
        unconfirmedRecord<ListeningModes>("unavailable", 30, null, null),
        unconfirmedRecord<ConversationAwarenessState>("read-failed", 30, "on", null),
      ),
    expectedDeviceRowText: "Unknown device",
  },
])("names the device in the device row when $name", ({ givenStore, expectedDeviceRowText }) => {
  // Given
  const confirmedStateStore = givenStore();

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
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
  // Given
  const confirmedStateStore = store(
    confirmedRecord("transparency", 60, scenario.deviceName),
    confirmedRecord("on", 60, scenario.deviceName),
  );

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: scenario.isRefreshPodsStatusTurnedOff,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "rows" ? { text: card.deviceRow.text, actions: card.deviceRow.actions } : card).toEqual(
    scenario.expected,
  );
});

test("the clock's tooltip gives the time the value was confirmed", () => {
  // Given
  const formatLocaleTime = Date.prototype.toLocaleTimeString;
  vi.spyOn(Date.prototype, "toLocaleTimeString").mockImplementation(function (
    this: Date,
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    return formatLocaleTime.call(this, locales ?? "en-GB", { ...options, timeZone: "UTC" });
  });
  const confirmedStateStore = store(
    {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: secondsAgo(300) },
      latestReadOutcome: "read-failed",
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: secondsAgo(30),
    },
    confirmedRecord("on", 30),
  );

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "rows" ? card.featureRows[0]?.clockTooltip : card).toBe(
    "Confirmed at 14:27 · Couldn't read the latest state",
  );
});
