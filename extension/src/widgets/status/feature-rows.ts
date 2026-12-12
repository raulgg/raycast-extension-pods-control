import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../../features/presentation";
import type { ConfirmedStateStore, FeatureRecord } from "../../confirmed-state/format";
import type { ConversationAwarenessState, ListeningModes } from "../../features/types";
import type { CardAction, FeatureRow, FeatureRowId } from "./card-model";

const NO_VALUE = "—";
const UNAVAILABLE_VALUE = "Unavailable";
const REFRESH_PODS_STATUS_TURNED_OFF_REASON = "Refresh Pods Status is turned off";
const READ_FAILED_REASON = "Couldn't read the latest state";

/** What every feature row on one card is built from besides its own feature record. */
export interface FeatureRowCardFacts {
  refreshPodsStatusOrSettingsAction: CardAction;
  /** Whether Refresh Pods Status is turned off and the latest read finished 10 s ago or more. */
  isOutdatedWhileRefreshPodsStatusIsTurnedOff: boolean;
  /** The device row's name, or null when it shows "Unknown device". */
  chosenDeviceName: string | null;
}

interface FeatureRowDefinition<State> {
  id: FeatureRowId;
  featureName: string;
  controlCommandAction: CardAction;
  formatValue: (state: State) => string;
  createUnavailableIconTooltip: (chosenDeviceName: string | null) => string;
}

const LISTENING_MODE_ROW_DEFINITION = {
  id: "listening-mode",
  featureName: "Listening Mode",
  controlCommandAction: "cycle-listening-mode",
  formatValue: listeningModeSubtitle,
  createUnavailableIconTooltip: () => "Listening Mode is Unavailable.",
} as const satisfies FeatureRowDefinition<ListeningModes>;

const CONVERSATION_AWARENESS_ROW_DEFINITION = {
  id: "conversation-awareness",
  featureName: "Conversation Awareness",
  controlCommandAction: "toggle-conversation-awareness",
  formatValue: conversationAwarenessSubtitle,
  createUnavailableIconTooltip: (chosenDeviceName) =>
    `Conversation Awareness is Unavailable while ${chosenDeviceName ?? "the device"} isn't the audio output.`,
} as const satisfies FeatureRowDefinition<ConversationAwarenessState>;

function formatClockTime(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function createClockTooltip(confirmedAtEpochMilliseconds: number, reason: string): string {
  return `Confirmed at ${formatClockTime(confirmedAtEpochMilliseconds)} · ${reason}`;
}

/** The clock's tooltip when the confirmed value may be out of date, or null when the row shows no clock. */
function createClockTooltipIfPossiblyOutOfDate(
  hasLatestReadFailed: boolean,
  confirmedAtEpochMilliseconds: number,
  cardFacts: FeatureRowCardFacts,
): string | null {
  if (cardFacts.isOutdatedWhileRefreshPodsStatusIsTurnedOff) {
    return createClockTooltip(confirmedAtEpochMilliseconds, REFRESH_PODS_STATUS_TURNED_OFF_REASON);
  }
  return hasLatestReadFailed ? createClockTooltip(confirmedAtEpochMilliseconds, READ_FAILED_REASON) : null;
}

/** A row with no confirmed value to change, so it offers only Refresh Pods Status or Open Extension Settings. */
function createFeatureRowWithoutControlCommand(
  id: FeatureRowId,
  text: string,
  iconTooltip: string,
  cardFacts: FeatureRowCardFacts,
): FeatureRow {
  return { id, text, iconTooltip, clockTooltip: null, actions: [cardFacts.refreshPodsStatusOrSettingsAction] };
}

/** The feature's row, or null when the feature isn't Supported and its row is left out. */
function createFeatureRow<State>(
  definition: FeatureRowDefinition<State>,
  record: FeatureRecord<State> | null,
  cardFacts: FeatureRowCardFacts,
): FeatureRow | null {
  if (record === null) {
    return createFeatureRowWithoutControlCommand(definition.id, NO_VALUE, definition.featureName, cardFacts);
  }
  if (record.latestReadOutcome === "not-supported") return null;
  if (record.latestReadOutcome === "unavailable") {
    const iconTooltip = definition.createUnavailableIconTooltip(cardFacts.chosenDeviceName);
    return createFeatureRowWithoutControlCommand(definition.id, UNAVAILABLE_VALUE, iconTooltip, cardFacts);
  }
  if (record.lastConfirmed === null) {
    return createFeatureRowWithoutControlCommand(definition.id, NO_VALUE, definition.featureName, cardFacts);
  }

  const { state, confirmedAtEpochMilliseconds } = record.lastConfirmed;
  // A Not connected or Multiple devices connected outcome that reaches a row is older than a confirmed read of
  // the other feature (it would have emptied the card otherwise), so it shows as a failed read.
  const hasLatestReadFailed = record.latestReadOutcome !== null;
  return {
    id: definition.id,
    text: definition.formatValue(state),
    iconTooltip: definition.featureName,
    clockTooltip: createClockTooltipIfPossiblyOutOfDate(hasLatestReadFailed, confirmedAtEpochMilliseconds, cardFacts),
    actions: [definition.controlCommandAction, cardFacts.refreshPodsStatusOrSettingsAction],
  };
}

export function createFeatureRows(store: ConfirmedStateStore, cardFacts: FeatureRowCardFacts): FeatureRow[] {
  return [
    createFeatureRow(LISTENING_MODE_ROW_DEFINITION, store.listeningMode, cardFacts),
    createFeatureRow(CONVERSATION_AWARENESS_ROW_DEFINITION, store.conversationAwareness, cardFacts),
  ].filter((row): row is FeatureRow => row !== null);
}

export function showsNoValue(featureRow: FeatureRow): boolean {
  return featureRow.text === NO_VALUE;
}
