import { expect, test } from "vitest";
import type { ConfirmedStateStore, FeatureRecord, ReadOutcome } from "@/confirmed-state/read";
import type { ConversationAwarenessState, ListeningModes } from "@/features/types";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

const NOW_EPOCH_MILLISECONDS = 1_765_463_520_000;

function secondsAgo(seconds: number): number {
  return NOW_EPOCH_MILLISECONDS - seconds * 1000;
}

function confirmedRecord<State>(state: State, readFinishedSecondsAgo: number): FeatureRecord<State> {
  return {
    lastConfirmed: { state, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo) },
    latestReadOutcome: null,
    deviceName: "AirPods Pro",
    latestReadFinishedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo),
  };
}

function unconfirmedRecord<State>(
  outcome: ReadOutcome,
  readFinishedSecondsAgo: number,
  lastConfirmedState: State | null = null,
): FeatureRecord<State> {
  return {
    lastConfirmed:
      lastConfirmedState === null
        ? null
        : { state: lastConfirmedState, confirmedAtEpochMilliseconds: secondsAgo(readFinishedSecondsAgo + 300) },
    latestReadOutcome: outcome,
    deviceName: "AirPods Pro",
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
    name: "both features were confirmed by their latest reads",
    givenStore: () => store(confirmedRecord("noise-cancellation", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Noise Cancellation ●",
        isStale: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "refresh-pods-status"],
  },
  {
    name: "Listening Mode's latest read failed after a confirmed state",
    givenStore: () => store(unconfirmedRecord("read-failed", 30, "transparency"), confirmedRecord("off", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: true,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        value: "Off ○̸",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "refresh-pods-status"],
  },
  {
    name: "Listening Mode's latest read failed with nothing confirmed before",
    givenStore: () => store(unconfirmedRecord("read-failed", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      { id: "listening-mode", value: "—", isStale: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness"],
  },
  {
    name: "Conversation Awareness is Unavailable after a confirmed state",
    givenStore: () => store(confirmedRecord("adaptive", 30), unconfirmedRecord("unavailable", 30, "on")),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Adaptive ◑",
        isStale: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      { id: "conversation-awareness", value: "Unavailable", isStale: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status"],
  },
  {
    name: "both features are Unavailable",
    givenStore: () =>
      store(unconfirmedRecord("unavailable", 30, "transparency"), unconfirmedRecord("unavailable", 30, "on")),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      { id: "listening-mode", value: "Unavailable", isStale: false, actions: ["refresh-pods-status"] },
      { id: "conversation-awareness", value: "Unavailable", isStale: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status"],
  },
  {
    name: "Conversation Awareness is not Supported",
    givenStore: () => store(confirmedRecord("transparency", 30), unconfirmedRecord("not-supported", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status"],
  },
  {
    name: "Listening Mode is not Supported",
    givenStore: () => store(unconfirmedRecord("not-supported", 30), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      { id: "listening-mode", value: "Unavailable", isStale: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness"],
  },
  {
    name: "Conversation Awareness was never read",
    givenStore: () => store(confirmedRecord("off", 30), null),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Off ○̸",
        isStale: false,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      { id: "conversation-awareness", value: "—", isStale: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "refresh-pods-status"],
  },
  {
    name: "Not connected is older than the other feature's confirmed read",
    givenStore: () => store(unconfirmedRecord("not-connected", 60, "transparency"), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: true,
        actions: ["cycle-listening-mode", "refresh-pods-status"],
      },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "refresh-pods-status"],
  },
  {
    name: "Multiple devices connected with nothing confirmed is older than the other feature's confirmed read",
    givenStore: () => store(unconfirmedRecord("multiple-devices-connected", 60), confirmedRecord("on", 30)),
    isRefreshPodsStatusTurnedOff: false,
    expectedStats: [
      { id: "listening-mode", value: "—", isStale: false, actions: ["refresh-pods-status"] },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "refresh-pods-status"],
      },
    ],
    expectedCardActions: ["refresh-pods-status", "toggle-conversation-awareness"],
  },
  {
    name: "Refresh Pods Status is turned off and the latest read finished 9.999 s ago",
    givenStore: () => store(confirmedRecord("transparency", 9.999), confirmedRecord("on", 9.999)),
    isRefreshPodsStatusTurnedOff: true,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: false,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "open-extension-settings"],
  },
  {
    name: "Refresh Pods Status is turned off and the latest read finished 10 s ago",
    givenStore: () => store(confirmedRecord("transparency", 10), confirmedRecord("on", 10)),
    isRefreshPodsStatusTurnedOff: true,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: true,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: true,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "open-extension-settings"],
  },
  {
    name: "Refresh Pods Status is turned off and only the other feature's read finished less than 10 s ago",
    givenStore: () => store(confirmedRecord("transparency", 60), confirmedRecord("on", 5)),
    isRefreshPodsStatusTurnedOff: true,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: false,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      {
        id: "conversation-awareness",
        value: "On ●",
        isStale: false,
        actions: ["toggle-conversation-awareness", "open-extension-settings"],
      },
    ],
    expectedCardActions: ["cycle-listening-mode", "toggle-conversation-awareness", "open-extension-settings"],
  },
  {
    name: "Refresh Pods Status is turned off and a stat has no value",
    givenStore: () => store(confirmedRecord("transparency", 60), unconfirmedRecord("read-failed", 60)),
    isRefreshPodsStatusTurnedOff: true,
    expectedStats: [
      {
        id: "listening-mode",
        value: "Transparency ○",
        isStale: true,
        actions: ["cycle-listening-mode", "open-extension-settings"],
      },
      { id: "conversation-awareness", value: "—", isStale: false, actions: ["open-extension-settings"] },
    ],
    expectedCardActions: ["cycle-listening-mode", "open-extension-settings"],
  },
])("shows each stat when $name", ({ givenStore, isRefreshPodsStatusTurnedOff, expectedStats, expectedCardActions }) => {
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
  expect(card.kind).toBe("stats");
  if (card.kind !== "stats") return;
  expect(card.stats.map(({ id, value, isStale, actions }) => ({ id, value, isStale, actions }))).toEqual(expectedStats);
  expect(card.actions).toEqual(expectedCardActions);
});

test("gives each stat a title and leaves the tooltip out when no device name is known", () => {
  // Given
  const confirmedStateStore = store(
    { ...confirmedRecord<ListeningModes>("transparency", 30), deviceName: null },
    { ...confirmedRecord<ConversationAwarenessState>("on", 30), deviceName: null },
  );

  // When
  const card = mapConfirmedStateToCard({
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  // Then
  expect(card.kind === "stats" ? card.stats.map(({ title, tooltip }) => ({ title, tooltip })) : card).toEqual([
    { title: "Listening Mode", tooltip: null },
    { title: "Conversation Awareness", tooltip: null },
  ]);
});
