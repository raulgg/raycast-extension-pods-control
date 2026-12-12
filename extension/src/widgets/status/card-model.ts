import type { ConfirmedStateStore } from "../../confirmed-state/read";

export type CommandAction =
  "cycle-listening-mode" | "toggle-conversation-awareness" | "refresh-pods-status" | "manage-cli";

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

export interface CardMappingArguments {
  store: ConfirmedStateStore;
  /** Whether this widget refresh's launch of Refresh Pods Status failed because the command is turned off. */
  isRefreshPodsStatusTurnedOff: boolean;
  isCliInstalled: boolean;
  nowEpochMilliseconds: number;
}
