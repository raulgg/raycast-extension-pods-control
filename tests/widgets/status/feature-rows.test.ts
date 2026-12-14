import { expect, test, vi } from "vitest";
import { NOW_EPOCH_MILLISECONDS } from "../../fixtures/fixed-clock";
import { createConfirmedFeature, createStatusRecord, createUnconfirmedFeature } from "../../fixtures/status-record";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "both features were confirmed by their latest reads",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("noise-cancellation"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed", "transparency"),
        conversationAwareness: createConfirmedFeature("off"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("read-failed"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("unavailable", "transparency"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("adaptive"),
        conversationAwareness: createUnconfirmedFeature("unavailable", "on"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("unavailable", "transparency"),
        conversationAwareness: createUnconfirmedFeature("unavailable", "on"),
      }),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness is not Supported",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("transparency"),
        conversationAwareness: createUnconfirmedFeature("not-supported"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("unavailable"),
        conversationAwareness: createUnconfirmedFeature("not-supported"),
      }),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is not Supported",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("not-supported"),
        conversationAwareness: createConfirmedFeature("on"),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createUnconfirmedFeature("not-supported"),
        conversationAwareness: createUnconfirmedFeature("unavailable", "on"),
      }),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness has no confirmed state yet",
    givenStatusRecord: () =>
      createStatusRecord({
        listeningMode: createConfirmedFeature("off"),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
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
    name: "Refresh Pods Status is turned off and the latest read finished 9.999 s ago",
    givenStatusRecord: () =>
      createStatusRecord({
        readFinishedSecondsAgo: 9.999,
        listeningMode: createConfirmedFeature("transparency", 9.999),
        conversationAwareness: createConfirmedFeature("on", 9.999),
      }),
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
    givenStatusRecord: () =>
      createStatusRecord({
        readFinishedSecondsAgo: 10,
        listeningMode: createConfirmedFeature("transparency", 10),
        conversationAwareness: createConfirmedFeature("on", 10),
      }),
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
    name: "Refresh Pods Status is turned off and a feature row has no value",
    givenStatusRecord: () =>
      createStatusRecord({
        readFinishedSecondsAgo: 60,
        listeningMode: createConfirmedFeature("transparency", 60),
        conversationAwareness: createUnconfirmedFeature("read-failed"),
      }),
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
  ({ givenStatusRecord, isRefreshPodsStatusTurnedOff, expectedFeatureRows, expectedCardActions }) => {
    const statusRecord = givenStatusRecord();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending: false,
      statusRecord,
      isCliInstalled: true,
      isRefreshPodsStatusTurnedOff,
      nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
    });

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

test("the clock's tooltip gives the time the value was confirmed", () => {
  const formatLocaleTime = Date.prototype.toLocaleTimeString;
  vi.spyOn(Date.prototype, "toLocaleTimeString").mockImplementation(function (
    this: Date,
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    return formatLocaleTime.call(this, locales ?? "en-GB", { ...options, timeZone: "UTC" });
  });
  const statusRecord = createStatusRecord({
    listeningMode: createUnconfirmedFeature("read-failed", "transparency", 300),
  });

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    statusRecord,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "rows" ? card.featureRows[0]?.clockTooltip : card).toBe(
    "Confirmed at 14:27 · Couldn't read the latest state",
  );
});
