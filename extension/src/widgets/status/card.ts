import {
  getLatestReadFinishedAtEpochMilliseconds,
  type ConfirmedStateStore,
  type FeatureRecord,
} from "../../confirmed-state/read";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../../features/presentation";
import { type CommandAction } from "./action-launches";
import { hasLatestReadFinishedRecently } from "./store-queries";
import type { ConversationAwarenessState, ListeningModes } from "../../features/types";

export type CardAction = CommandAction | "open-extension-settings" | "open-bluetooth-settings";

export type EmptyCardState =
  | "cli-missing"
  | "not-read-yet"
  | "refresh-pods-status-turned-off"
  | "not-connected"
  | "multiple-devices-connected"
  | "no-value-to-show";

export type EmptyCardRowId =
  | "device"
  | "bluetooth-settings"
  | "couldnt-read-status"
  | "manage-cli"
  | "cli-not-installed"
  | "refresh-pods-status-turned-off"
  | "extension-settings";

/** A warning row names a problem the user has to fix. */
export type RowEmphasis = "primary" | "secondary" | "warning";

export interface EmptyCardRow {
  id: EmptyCardRowId;
  text: string;
  emphasis: RowEmphasis;
  iconTooltip: string;
  actions: CardAction[];
}

export interface EmptyCard {
  kind: "empty";
  state: EmptyCardState;
  rows: EmptyCardRow[];
  actions: CardAction[];
}

export interface DeviceRow {
  /** The chosen device name, or "Unknown device". */
  text: string;
  iconTooltip: string;
  actions: CardAction[];
}

export type FeatureRowId = "listening-mode" | "conversation-awareness";

export interface FeatureRow {
  id: FeatureRowId;
  /** The value, "Unavailable", or "—". */
  text: string;
  iconTooltip: string;
  /** Present only when the value may be out of date, which shows the clock. */
  clockTooltip: string | null;
  actions: CardAction[];
}

export interface RowsCard {
  kind: "rows";
  deviceRow: DeviceRow;
  featureRows: FeatureRow[];
  actions: CardAction[];
}

export type Card = EmptyCard | RowsCard;

export interface CardInputs {
  store: ConfirmedStateStore;
  /** Whether this widget refresh's launch of Refresh Pods Status failed because the command is turned off. */
  isRefreshPodsStatusTurnedOff: boolean;
  isCliInstalled: boolean;
  nowEpochMilliseconds: number;
}

const NO_VALUE = "—";
const UNAVAILABLE_VALUE = "Unavailable";
const UNKNOWN_DEVICE_TEXT = "Unknown device";
const DEVICE_ICON_TOOLTIP = "Device";
const REFRESH_PODS_STATUS_TURNED_OFF_REASON = "Refresh Pods Status is turned off";
const READ_FAILED_REASON = "Couldn't read the latest state";

const MANAGE_CLI_ROW: EmptyCardRow = {
  id: "manage-cli",
  text: "Manage CLI",
  emphasis: "secondary",
  iconTooltip: "Install, update, or repair the CLI",
  actions: ["manage-cli"],
};

const EXTENSION_SETTINGS_ROW: EmptyCardRow = {
  id: "extension-settings",
  text: "Extension Settings",
  emphasis: "secondary",
  iconTooltip: "Turn on Refresh Pods Status in Raycast Settings",
  actions: ["open-extension-settings"],
};

const CONNECTION_CARD_ROWS: Record<ConnectionOutcome, { deviceRowText: string; bluetoothSettingsTooltip: string }> = {
  "not-connected": {
    deviceRowText: "Not connected",
    bluetoothSettingsTooltip: "Connect your AirPods or Beats to your Mac",
  },
  "multiple-devices-connected": {
    deviceRowText: "Multiple devices",
    bluetoothSettingsTooltip: "Disconnect all but one pair of AirPods or Beats",
  },
};

interface FeatureRowContext {
  refreshPodsStatusOrSettingsAction: CardAction;
  /** Whether Refresh Pods Status is turned off and the latest read finished 10 s ago or more. */
  isOutdatedWhileRefreshPodsStatusIsTurnedOff: boolean;
  /** The device row's name, or null when it shows "Unknown device". */
  deviceRowName: string | null;
}

interface FeatureRowDefinition<State> {
  id: FeatureRowId;
  featureName: string;
  controlCommandAction: CardAction;
  formatValue: (state: State) => string;
  createUnavailableIconTooltip: (deviceRowName: string | null) => string;
}

const LISTENING_MODE_ROW = {
  id: "listening-mode",
  featureName: "Listening Mode",
  controlCommandAction: "cycle-listening-mode",
  formatValue: listeningModeSubtitle,
  createUnavailableIconTooltip: () => "Listening Mode is Unavailable.",
} as const satisfies FeatureRowDefinition<ListeningModes>;

const CONVERSATION_AWARENESS_ROW = {
  id: "conversation-awareness",
  featureName: "Conversation Awareness",
  controlCommandAction: "toggle-conversation-awareness",
  formatValue: conversationAwarenessSubtitle,
  createUnavailableIconTooltip: (deviceRowName) =>
    `Conversation Awareness is Unavailable while ${deviceRowName ?? "the device"} isn't the audio output.`,
} as const satisfies FeatureRowDefinition<ConversationAwarenessState>;

/** R: Refresh Pods Status, or Open Extension Settings when this widget refresh found it turned off. */
function selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff: boolean): CardAction {
  return isRefreshPodsStatusTurnedOff ? "open-extension-settings" : "refresh-pods-status";
}

function createCliMissingCard(): EmptyCard {
  return {
    kind: "empty",
    state: "cli-missing",
    rows: [
      {
        id: "cli-not-installed",
        text: "CLI not installed",
        emphasis: "warning",
        iconTooltip: "Open Manage CLI to set it up",
        actions: ["manage-cli"],
      },
      MANAGE_CLI_ROW,
    ],
    actions: ["manage-cli"],
  };
}

function createNotReadYetCard(): EmptyCard {
  return {
    kind: "empty",
    state: "not-read-yet",
    rows: [
      { id: "device", text: "Reading status…", emphasis: "secondary", iconTooltip: DEVICE_ICON_TOOLTIP, actions: [] },
    ],
    actions: [],
  };
}

function createRefreshPodsStatusTurnedOffCard(): EmptyCard {
  return {
    kind: "empty",
    state: "refresh-pods-status-turned-off",
    rows: [
      {
        id: "refresh-pods-status-turned-off",
        text: "Refresh Pods Status off",
        emphasis: "warning",
        iconTooltip: "Refresh Pods Status is turned off. Turn it on to show the status here",
        actions: ["open-extension-settings"],
      },
      EXTENSION_SETTINGS_ROW,
    ],
    actions: ["open-extension-settings"],
  };
}

/** The device row never names the device: the stored name may belong to another device. */
function createConnectionCard(
  connectionOutcome: ConnectionOutcome,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard {
  const { deviceRowText, bluetoothSettingsTooltip } = CONNECTION_CARD_ROWS[connectionOutcome];
  return {
    kind: "empty",
    state: connectionOutcome,
    rows: [
      {
        id: "device",
        text: deviceRowText,
        emphasis: "primary",
        iconTooltip: DEVICE_ICON_TOOLTIP,
        actions: ["open-bluetooth-settings", refreshPodsStatusOrSettingsAction],
      },
      {
        id: "bluetooth-settings",
        text: "Bluetooth Settings",
        emphasis: "secondary",
        iconTooltip: bluetoothSettingsTooltip,
        actions: ["open-bluetooth-settings"],
      },
    ],
    actions: [refreshPodsStatusOrSettingsAction, "open-bluetooth-settings"],
  };
}

/** The warning row's tooltip follows R, because a click on the row runs R. */
function createNoValueToShowCard(
  deviceRowName: string | null,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard {
  const deviceRow = createDeviceRow(deviceRowName, refreshPodsStatusOrSettingsAction);
  return {
    kind: "empty",
    state: "no-value-to-show",
    rows: [
      { id: "device", emphasis: "secondary", ...deviceRow },
      {
        id: "couldnt-read-status",
        text: "Couldn't read status",
        emphasis: "warning",
        iconTooltip:
          refreshPodsStatusOrSettingsAction === "open-extension-settings"
            ? "Turn on Refresh Pods Status to try again"
            : "Run Refresh Pods Status to try again",
        actions: [refreshPodsStatusOrSettingsAction, "manage-cli"],
      },
      MANAGE_CLI_ROW,
    ],
    actions: [refreshPodsStatusOrSettingsAction, "manage-cli"],
  };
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

/**
 * The device name from the feature record whose latest read finished last, the listening mode's when both
 * finished together, or the other record's when that one has none. A control command writes only its own
 * feature's record, so the two can name different devices until the next status refresh.
 */
function chooseDeviceName({ listeningMode, conversationAwareness }: ConfirmedStateStore): string | null {
  if (listeningMode === null || conversationAwareness === null) {
    return listeningMode?.deviceName ?? conversationAwareness?.deviceName ?? null;
  }
  const [newerRecord, olderRecord] =
    conversationAwareness.latestReadFinishedAtEpochMilliseconds > listeningMode.latestReadFinishedAtEpochMilliseconds
      ? [conversationAwareness, listeningMode]
      : [listeningMode, conversationAwareness];
  return newerRecord.deviceName ?? olderRecord.deviceName;
}

function createDeviceRow(deviceRowName: string | null, refreshPodsStatusOrSettingsAction: CardAction): DeviceRow {
  return {
    text: deviceRowName ?? UNKNOWN_DEVICE_TEXT,
    iconTooltip: DEVICE_ICON_TOOLTIP,
    actions: ["open-bluetooth-settings", refreshPodsStatusOrSettingsAction],
  };
}

function formatClockTime(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function createClockTooltip(confirmedAtEpochMilliseconds: number, reason: string): string {
  return `Confirmed at ${formatClockTime(confirmedAtEpochMilliseconds)} · ${reason}`;
}

/** The feature's row, or null when the feature isn't Supported and its row is left out. */
function createFeatureRow<State>(
  definition: FeatureRowDefinition<State>,
  record: FeatureRecord<State> | null,
  context: FeatureRowContext,
): FeatureRow | null {
  const createRowOfferingOnlyRefreshPodsStatusOrSettings = (text: string, iconTooltip: string): FeatureRow => ({
    id: definition.id,
    text,
    iconTooltip,
    clockTooltip: null,
    actions: [context.refreshPodsStatusOrSettingsAction],
  });

  if (record === null) return createRowOfferingOnlyRefreshPodsStatusOrSettings(NO_VALUE, definition.featureName);

  const { lastConfirmed, latestReadOutcome } = record;
  if (latestReadOutcome === "not-supported") return null;
  if (latestReadOutcome === "unavailable") {
    return createRowOfferingOnlyRefreshPodsStatusOrSettings(
      UNAVAILABLE_VALUE,
      definition.createUnavailableIconTooltip(context.deviceRowName),
    );
  }
  if (lastConfirmed === null) return createRowOfferingOnlyRefreshPodsStatusOrSettings(NO_VALUE, definition.featureName);

  // A Not connected or Multiple devices connected outcome that reaches a row is older than a confirmed read of
  // the other feature (it would have emptied the card otherwise), so it shows as a failed read.
  const hasLatestReadFailed = latestReadOutcome !== null;
  const isPossiblyOutOfDate = hasLatestReadFailed || context.isOutdatedWhileRefreshPodsStatusIsTurnedOff;
  const outOfDateReason = context.isOutdatedWhileRefreshPodsStatusIsTurnedOff
    ? REFRESH_PODS_STATUS_TURNED_OFF_REASON
    : READ_FAILED_REASON;
  return {
    id: definition.id,
    text: definition.formatValue(lastConfirmed.state),
    iconTooltip: definition.featureName,
    clockTooltip: isPossiblyOutOfDate
      ? createClockTooltip(lastConfirmed.confirmedAtEpochMilliseconds, outOfDateReason)
      : null,
    actions: [definition.controlCommandAction, context.refreshPodsStatusOrSettingsAction],
  };
}

function createFeatureRows(store: ConfirmedStateStore, context: FeatureRowContext): FeatureRow[] {
  return [
    createFeatureRow(LISTENING_MODE_ROW, store.listeningMode, context),
    createFeatureRow(CONVERSATION_AWARENESS_ROW, store.conversationAwareness, context),
  ].filter((row): row is FeatureRow => row !== null);
}

/**
 * The card's actions: the first feature row's first action (the primary action, run on Enter), Toggle
 * Conversation Awareness when that row can be changed, R unless it's already there, then Open Bluetooth
 * Settings. The card's panel holds every action, so ⌘K on the card reaches each one.
 */
function orderCardActions(featureRows: FeatureRow[], refreshPodsStatusOrSettingsAction: CardAction): CardAction[] {
  const cardActions: CardAction[] = [featureRows[0].actions[0]];
  const canToggleConversationAwareness = featureRows.some((row) =>
    row.actions.includes("toggle-conversation-awareness"),
  );
  if (canToggleConversationAwareness && !cardActions.includes("toggle-conversation-awareness")) {
    cardActions.push("toggle-conversation-awareness");
  }
  if (!cardActions.includes(refreshPodsStatusOrSettingsAction)) cardActions.push(refreshPodsStatusOrSettingsAction);
  cardActions.push("open-bluetooth-settings");
  return cardActions;
}

/** Choose the empty card for a store that has no rows to show, or null when the card shows rows. */
function chooseEmptyCardBeforeRows(
  inputs: CardInputs,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard | null {
  const { store, isRefreshPodsStatusTurnedOff, isCliInstalled } = inputs;
  if (!isCliInstalled) return createCliMissingCard();

  if (getLatestReadFinishedAtEpochMilliseconds(store) === null) {
    return isRefreshPodsStatusTurnedOff ? createRefreshPodsStatusTurnedOffCard() : createNotReadYetCard();
  }

  const connectionOutcome = selectConnectionOutcome(store);
  if (connectionOutcome !== null) return createConnectionCard(connectionOutcome, refreshPodsStatusOrSettingsAction);
  return null;
}

/** Map the last confirmed state to what the Pods Status widget's card shows. */
export function mapConfirmedStateToCard(inputs: CardInputs): Card {
  const { store, isRefreshPodsStatusTurnedOff, nowEpochMilliseconds } = inputs;
  const refreshPodsStatusOrSettingsAction = selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff);

  const emptyCard = chooseEmptyCardBeforeRows(inputs, refreshPodsStatusOrSettingsAction);
  if (emptyCard !== null) return emptyCard;

  const deviceRowName = chooseDeviceName(store);
  const featureRows = createFeatureRows(store, {
    refreshPodsStatusOrSettingsAction,
    isOutdatedWhileRefreshPodsStatusIsTurnedOff:
      isRefreshPodsStatusTurnedOff && !hasLatestReadFinishedRecently(store, nowEpochMilliseconds),
    deviceRowName,
  });
  if (featureRows.every((row) => row.text === NO_VALUE)) {
    return createNoValueToShowCard(deviceRowName, refreshPodsStatusOrSettingsAction);
  }
  return {
    kind: "rows",
    deviceRow: createDeviceRow(deviceRowName, refreshPodsStatusOrSettingsAction),
    featureRows,
    actions: orderCardActions(featureRows, refreshPodsStatusOrSettingsAction),
  };
}
