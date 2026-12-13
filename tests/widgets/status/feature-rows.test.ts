import { expect, test, vi } from "vitest";
import {
  createConfirmedRecord,
  createConfirmedStateStore,
  createUnconfirmedRecord,
} from "../../fixtures/confirmed-state-store";
import { NOW_EPOCH_MILLISECONDS, calculateEpochMillisecondsSecondsAgo } from "../../fixtures/fixed-clock";
import { mapConfirmedStateToCard } from "@/widgets/status/card";

test.each([
  {
    name: "both features were confirmed by their latest reads",
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("noise-cancellation", 30), createConfirmedRecord("on", 30)),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("read-failed", 30, "transparency"),
        createConfirmedRecord("off", 30),
      ),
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
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("read-failed", 30), createConfirmedRecord("on", 30)),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("unavailable", 30, "transparency"),
        createConfirmedRecord("on", 30),
      ),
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
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("adaptive", 30),
        createUnconfirmedRecord("unavailable", 30, "on"),
      ),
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
      createConfirmedStateStore(
        createUnconfirmedRecord("unavailable", 30, "transparency"),
        createUnconfirmedRecord("unavailable", 30, "on"),
      ),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness is not Supported",
    givenStore: () =>
      createConfirmedStateStore(
        createConfirmedRecord("transparency", 30),
        createUnconfirmedRecord("not-supported", 30),
      ),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("unavailable", 30),
        createUnconfirmedRecord("not-supported", 30),
      ),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "listening-mode", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Listening Mode is not Supported",
    givenStore: () =>
      createConfirmedStateStore(createUnconfirmedRecord("not-supported", 30), createConfirmedRecord("on", 30)),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-supported", 30),
        createUnconfirmedRecord("unavailable", 30, "on"),
      ),
    isRefreshPodsStatusTurnedOff: false,
    expectedFeatureRows: [
      { id: "conversation-awareness", text: "Unavailable", hasClock: false, actions: ["refresh-pods-status"] },
    ],
    expectedCardActions: ["refresh-pods-status", "open-bluetooth-settings"],
  },
  {
    name: "Conversation Awareness was never read",
    givenStore: () => createConfirmedStateStore(createConfirmedRecord("off", 30), null),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("not-connected", 60, "transparency"),
        createConfirmedRecord("on", 30),
      ),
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
    givenStore: () =>
      createConfirmedStateStore(
        createUnconfirmedRecord("multiple-devices-connected", 60),
        createConfirmedRecord("on", 30),
      ),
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
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 9.999), createConfirmedRecord("on", 9.999)),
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
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 10), createConfirmedRecord("on", 10)),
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
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 60), createConfirmedRecord("on", 5)),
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
    givenStore: () =>
      createConfirmedStateStore(createConfirmedRecord("transparency", 60), createUnconfirmedRecord("read-failed", 60)),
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
    const confirmedStateStore = givenStore();

    const card = mapConfirmedStateToCard({
      isStatusRefreshRequestPending: false,
      store: confirmedStateStore,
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
  const confirmedStateStore = createConfirmedStateStore(
    {
      lastConfirmed: { state: "transparency", confirmedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(300) },
      latestReadOutcome: "read-failed",
      deviceName: "AirPods Pro",
      latestReadFinishedAtEpochMilliseconds: calculateEpochMillisecondsSecondsAgo(30),
    },
    createConfirmedRecord("on", 30),
  );

  const card = mapConfirmedStateToCard({
    isStatusRefreshRequestPending: false,
    store: confirmedStateStore,
    isCliInstalled: true,
    isRefreshPodsStatusTurnedOff: false,
    nowEpochMilliseconds: NOW_EPOCH_MILLISECONDS,
  });

  expect(card.kind === "rows" ? card.featureRows[0]?.clockTooltip : card).toBe(
    "Confirmed at 14:27 · Couldn't read the latest state",
  );
});
