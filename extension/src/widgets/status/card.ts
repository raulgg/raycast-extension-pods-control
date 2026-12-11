import {
  getLatestReadFinishedAtEpochMilliseconds,
  type ConfirmedStateStore,
  type FeatureRecord,
} from "../../confirmed-state/read";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../../features/presentation";
import { hasLatestReadFinishedRecently, type CommandAction } from "./launches";
import type { ConversationAwarenessState, ListeningModes } from "../../features/types";

export type CardAction = CommandAction | "open-extension-settings" | "open-bluetooth-settings";

export type EmptyCardState =
  | "cli-missing"
  | "not-read-yet"
  | "refresh-pods-status-turned-off"
  | "not-connected"
  | "multiple-devices-connected"
  | "no-value-to-show";

export interface EmptyCard {
  kind: "empty";
  state: EmptyCardState;
  title: string;
  subtitle: string | null;
  actions: CardAction[];
}

export type StatId = "listening-mode" | "conversation-awareness";

export interface Stat {
  id: StatId;
  title: string;
  value: string;
  isStale: boolean;
  tooltip: string | null;
  actions: CardAction[];
}

export interface StatsCard {
  kind: "stats";
  stats: Stat[];
  actions: CardAction[];
}

export type Card = EmptyCard | StatsCard;

export interface CardInputs {
  store: ConfirmedStateStore;
  /** Whether this widget refresh's launch of Refresh Pods Status failed because the command is turned off. */
  isRefreshPodsStatusTurnedOff: boolean;
  isCliInstalled: boolean;
  nowEpochMilliseconds: number;
}

const NO_VALUE = "—";
const UNAVAILABLE_VALUE = "Unavailable";
const REFRESH_PODS_STATUS_TURNED_OFF_REASON = "Refresh Pods Status is turned off";
const READ_FAILED_REASON = "Couldn't read the latest state";

const EMPTY_CARD_COPY: Record<EmptyCardState, { title: string; subtitle: string | null }> = {
  "cli-missing": { title: "CLI not installed", subtitle: "Open Manage CLI to set it up." },
  "not-read-yet": { title: "Reading status…", subtitle: null },
  "refresh-pods-status-turned-off": {
    title: "Refresh Pods Status is turned off",
    subtitle: "Turn it on to show the status here.",
  },
  "not-connected": { title: "Not connected", subtitle: "Connect your AirPods or Beats to your Mac." },
  "multiple-devices-connected": {
    title: "Multiple devices connected",
    subtitle: "Disconnect all but one pair of AirPods or Beats.",
  },
  "no-value-to-show": { title: "Couldn't read status", subtitle: null },
};

interface StatContext {
  refreshOrSettingsAction: CardAction;
  /** Whether Refresh Pods Status is turned off and the latest read finished 10 s ago or more. */
  isOutdatedWhileRefreshPodsStatusIsTurnedOff: boolean;
}

interface FeatureStatDefinition<State> {
  id: StatId;
  title: string;
  controlCommandAction: CardAction;
  formatValue: (state: State) => string;
  isLeftOutWhenNotSupported: boolean;
  unavailableTooltip: (deviceName: string | null) => string | null;
}

const LISTENING_MODE_STAT = {
  id: "listening-mode",
  title: "Listening Mode",
  controlCommandAction: "cycle-listening-mode",
  formatValue: listeningModeSubtitle,
  isLeftOutWhenNotSupported: false,
  unavailableTooltip: (deviceName) => deviceName,
} as const satisfies FeatureStatDefinition<ListeningModes>;

const CONVERSATION_AWARENESS_STAT = {
  id: "conversation-awareness",
  title: "Conversation Awareness",
  controlCommandAction: "toggle-conversation-awareness",
  formatValue: conversationAwarenessSubtitle,
  isLeftOutWhenNotSupported: true,
  unavailableTooltip: (deviceName) =>
    `Conversation Awareness is Unavailable while ${deviceName ?? "the device"} isn't the audio output.`,
} as const satisfies FeatureStatDefinition<ConversationAwarenessState>;

/** The R action: Refresh Pods Status, or Open Extension Settings when this widget refresh found it turned off. */
function selectRefreshOrSettingsAction(isRefreshPodsStatusTurnedOff: boolean): CardAction {
  return isRefreshPodsStatusTurnedOff ? "open-extension-settings" : "refresh-pods-status";
}

function createEmptyCard(state: EmptyCardState, actions: CardAction[]): EmptyCard {
  return { kind: "empty", state, ...EMPTY_CARD_COPY[state], actions };
}

type ConnectionOutcome = "not-connected" | "multiple-devices-connected";

function isConnectionOutcome(outcome: string | null): outcome is ConnectionOutcome {
  return outcome === "not-connected" || outcome === "multiple-devices-connected";
}

function getFeatureRecords(store: ConfirmedStateStore): FeatureRecord<unknown>[] {
  return [store.listeningMode, store.conversationAwareness].flatMap((record) => (record ? [record] : []));
}

/**
 * Not connected or Multiple devices connected empties the card only when no feature was confirmed by a
 * later read. The newer outcome wins, and Not connected wins over one from the same read.
 */
function selectConnectionOutcome(store: ConfirmedStateStore): ConnectionOutcome | null {
  const records = getFeatureRecords(store);
  const latestConfirmedReadFinishedAt = Math.max(
    ...records
      .filter((record) => record.latestReadOutcome === null)
      .map((record) => record.latestReadFinishedAtEpochMilliseconds),
  );
  const candidates = records
    .flatMap((record) =>
      isConnectionOutcome(record.latestReadOutcome)
        ? [{ outcome: record.latestReadOutcome, finishedAt: record.latestReadFinishedAtEpochMilliseconds }]
        : [],
    )
    .filter(({ finishedAt }) => finishedAt >= latestConfirmedReadFinishedAt)
    .sort(
      (first, second) =>
        second.finishedAt - first.finishedAt ||
        Number(second.outcome === "not-connected") - Number(first.outcome === "not-connected"),
    );
  return candidates[0]?.outcome ?? null;
}

function formatClockTime(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function joinTooltipParts(parts: Array<string | null>): string | null {
  const shownParts = parts.filter((part): part is string => part !== null);
  return shownParts.length > 0 ? shownParts.join(" · ") : null;
}

function createStaleTooltip(deviceName: string | null, confirmedAtEpochMilliseconds: number, reason: string) {
  return joinTooltipParts([deviceName, `Confirmed at ${formatClockTime(confirmedAtEpochMilliseconds)}`, reason]);
}

function mapFeatureToStat<State>(
  definition: FeatureStatDefinition<State>,
  record: FeatureRecord<State> | null,
  context: StatContext,
): Stat | null {
  const { refreshOrSettingsAction } = context;
  const createStatWithoutControlCommand = (value: string, tooltip: string | null): Stat => ({
    id: definition.id,
    title: definition.title,
    value,
    isStale: false,
    tooltip,
    actions: [refreshOrSettingsAction],
  });

  if (record === null) return createStatWithoutControlCommand(NO_VALUE, null);

  const { deviceName, lastConfirmed, latestReadOutcome } = record;
  if (latestReadOutcome === "unavailable") {
    return createStatWithoutControlCommand(UNAVAILABLE_VALUE, definition.unavailableTooltip(deviceName));
  }
  if (latestReadOutcome === "not-supported") {
    return definition.isLeftOutWhenNotSupported ? null : createStatWithoutControlCommand(UNAVAILABLE_VALUE, deviceName);
  }
  if (lastConfirmed === null) return createStatWithoutControlCommand(NO_VALUE, deviceName);

  // A Not connected or Multiple devices connected outcome that reaches a stat is older than a confirmed read of
  // the other feature (it would have emptied the card otherwise), so it shows as a failed read.
  const hasLatestReadFailed = latestReadOutcome !== null;
  const isStale = hasLatestReadFailed || context.isOutdatedWhileRefreshPodsStatusIsTurnedOff;
  const staleReason = context.isOutdatedWhileRefreshPodsStatusIsTurnedOff
    ? REFRESH_PODS_STATUS_TURNED_OFF_REASON
    : READ_FAILED_REASON;
  return {
    id: definition.id,
    title: definition.title,
    value: definition.formatValue(lastConfirmed.state),
    isStale,
    tooltip: isStale
      ? createStaleTooltip(deviceName, lastConfirmed.confirmedAtEpochMilliseconds, staleReason)
      : deviceName,
    actions: [definition.controlCommandAction, refreshOrSettingsAction],
  };
}

/**
 * The card's actions: the Listening Mode stat's first action (the primary action), then Toggle
 * Conversation Awareness when that stat can be changed, then R unless it's already first.
 */
function orderCardActions(stats: Stat[], refreshOrSettingsAction: CardAction): CardAction[] {
  const [listeningModeStat, conversationAwarenessStat] = stats;
  const cardActions = [listeningModeStat.actions[0]];
  if (conversationAwarenessStat?.actions.includes("toggle-conversation-awareness")) {
    cardActions.push("toggle-conversation-awareness");
  }
  if (!cardActions.includes(refreshOrSettingsAction)) cardActions.push(refreshOrSettingsAction);
  return cardActions;
}

function mapStoreToStats({ store, isRefreshPodsStatusTurnedOff, nowEpochMilliseconds }: CardInputs): Stat[] {
  const context: StatContext = {
    refreshOrSettingsAction: selectRefreshOrSettingsAction(isRefreshPodsStatusTurnedOff),
    isOutdatedWhileRefreshPodsStatusIsTurnedOff:
      isRefreshPodsStatusTurnedOff && !hasLatestReadFinishedRecently(store, nowEpochMilliseconds),
  };
  return [
    mapFeatureToStat(LISTENING_MODE_STAT, store.listeningMode, context),
    mapFeatureToStat(CONVERSATION_AWARENESS_STAT, store.conversationAwareness, context),
  ].filter((stat): stat is Stat => stat !== null);
}

/** Map the last confirmed state to what the Pods Status widget's card shows. */
export function mapConfirmedStateToCard(inputs: CardInputs): Card {
  const { store, isRefreshPodsStatusTurnedOff, isCliInstalled } = inputs;
  const refreshOrSettingsAction = selectRefreshOrSettingsAction(isRefreshPodsStatusTurnedOff);

  if (!isCliInstalled) return createEmptyCard("cli-missing", ["manage-cli"]);

  if (getLatestReadFinishedAtEpochMilliseconds(store) === null) {
    return isRefreshPodsStatusTurnedOff
      ? createEmptyCard("refresh-pods-status-turned-off", ["open-extension-settings"])
      : createEmptyCard("not-read-yet", []);
  }

  const connectionOutcome = selectConnectionOutcome(store);
  if (connectionOutcome !== null) {
    return createEmptyCard(connectionOutcome, [refreshOrSettingsAction, "open-bluetooth-settings"]);
  }

  const stats = mapStoreToStats(inputs);
  if (stats.every((stat) => stat.value === NO_VALUE)) {
    return createEmptyCard("no-value-to-show", [refreshOrSettingsAction, "manage-cli"]);
  }
  return { kind: "stats", stats, actions: orderCardActions(stats, refreshOrSettingsAction) };
}
