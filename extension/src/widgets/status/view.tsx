import { mkdirSync, watch } from "fs";
import { Action, ActionPanel, Color, environment, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { memo, useEffect, useState } from "react";
import { isCliInstalled } from "../../cli/discovery";
import {
  CONFIRMED_STATE_FILE_NAME,
  readConfirmedStateStore,
  type ConfirmedStateStore,
} from "../../confirmed-state/read";
import { COMMAND_ACTION_LAUNCHES, launchCommandFromAction, openBluetoothSettings } from "./action-launches";
import {
  mapConfirmedStateToCard,
  type Card,
  type CardAction,
  type EmptyCardRowId,
  type FeatureRowId,
  type RowEmphasis,
} from "./card";
import { requestStatusRefreshForWidgetRefresh } from "./status-refresh-request";

const CARD_ACTION_TITLES: Record<CardAction, string> = {
  "cycle-listening-mode": COMMAND_ACTION_LAUNCHES["cycle-listening-mode"].commandTitle,
  "toggle-conversation-awareness": COMMAND_ACTION_LAUNCHES["toggle-conversation-awareness"].commandTitle,
  "refresh-pods-status": COMMAND_ACTION_LAUNCHES["refresh-pods-status"].commandTitle,
  "manage-cli": COMMAND_ACTION_LAUNCHES["manage-cli"].commandTitle,
  "open-extension-settings": "Open Extension Settings",
  "open-bluetooth-settings": "Open Bluetooth Settings",
};

const FEATURE_ROW_ICONS: Record<FeatureRowId, Icon> = {
  "listening-mode": Icon.Waveform,
  "conversation-awareness": Icon.SpeechBubble,
};

const EMPTY_CARD_ROW_ICONS: Record<EmptyCardRowId, Icon> = {
  device: Icon.Airpods,
  "bluetooth-settings": Icon.Bluetooth,
  "couldnt-read-status": Icon.Warning,
  "cli-not-installed": Icon.Warning,
  "refresh-pods-status-turned-off": Icon.Warning,
  "manage-cli": Icon.Terminal,
  "extension-settings": Icon.Gear,
};

const ROW_EMPHASIS_COLORS: Record<RowEmphasis, { iconTintColor: Color; textColor: Color }> = {
  primary: { iconTintColor: Color.SecondaryText, textColor: Color.PrimaryText },
  secondary: { iconTintColor: Color.SecondaryText, textColor: Color.SecondaryText },
  warning: { iconTintColor: Color.Orange, textColor: Color.Orange },
};

interface CardRow {
  id: EmptyCardRowId | FeatureRowId;
  text: string;
  emphasis: RowEmphasis;
  icon: Icon;
  iconTooltip: string;
  clockTooltip: string | null;
  actions: CardAction[];
}

async function runCardAction(action: CardAction): Promise<void> {
  switch (action) {
    case "open-extension-settings":
      await openExtensionPreferences();
      return;
    case "open-bluetooth-settings":
      await openBluetoothSettings();
      return;
    default:
      await launchCommandFromAction(action);
  }
}

function createClockAccessories(clockTooltip: string | null) {
  if (clockTooltip === null) return undefined;
  return [{ icon: { source: Icon.Clock, tintColor: Color.SecondaryText }, tooltip: clockTooltip }];
}

function renderActionPanel(actions: CardAction[]) {
  if (actions.length === 0) return undefined;
  return (
    <ActionPanel>
      {actions.map((action) => (
        <Action key={action} title={CARD_ACTION_TITLES[action]} onAction={() => runCardAction(action)} />
      ))}
    </ActionPanel>
  );
}

/** The last confirmed state, read on the first render and again whenever a write replaces the store file. */
function useConfirmedStateStore(): ConfirmedStateStore {
  const [store, setStore] = useState(readConfirmedStateStore);
  useEffect(() => {
    try {
      mkdirSync(environment.supportPath, { recursive: true });
      // Watch the folder, not the file: each write renames a temporary file over the store file, which
      // replaces it and would end a watch on the file itself.
      const watcher = watch(environment.supportPath, (_eventType, fileName) => {
        if (fileName === CONFIRMED_STATE_FILE_NAME) setStore(readConfirmedStateStore());
      });
      watcher.on("error", (error) => console.error("Failed to watch the last confirmed state", error));
      // A write can land between the first render's read and the start of the watch.
      setStore(readConfirmedStateStore());
      return () => watcher.close();
    } catch (error) {
      console.error("Failed to watch the last confirmed state", error);
      return undefined;
    }
  }, []);
  return store;
}

/** Requests a status refresh after the first finished render, and reports whether Refresh Pods Status is turned off. */
function useStatusRefreshRequest(): boolean {
  const [isRefreshPodsStatusTurnedOff, setIsRefreshPodsStatusTurnedOff] = useState(false);
  useEffect(() => {
    // Not awaited: launchCommand settles only when Refresh Pods Status finishes, and the card has already
    // rendered the store. Only a turned-off result changes the card.
    void requestStatusRefreshForWidgetRefresh(readConfirmedStateStore(), Date.now()).then((requestOutcome) => {
      if (requestOutcome === "refresh-pods-status-turned-off") setIsRefreshPodsStatusTurnedOff(true);
    });
  }, []);
  return isRefreshPodsStatusTurnedOff;
}

function listCardRows(card: Card): CardRow[] {
  if (card.kind === "empty") {
    return card.rows.map((row) => ({ ...row, icon: EMPTY_CARD_ROW_ICONS[row.id], clockTooltip: null }));
  }
  return [
    { id: "device", emphasis: "secondary", icon: Icon.Airpods, clockTooltip: null, ...card.deviceRow },
    ...card.featureRows.map((row) => ({ ...row, emphasis: "primary" as const, icon: FEATURE_ROW_ICONS[row.id] })),
  ];
}

// Every row's title is empty and its text is in the subtitle, so all text starts in one column: Raycast keeps
// the title-to-subtitle spacing even for an empty title.
function renderCardRow(row: CardRow) {
  const { iconTintColor, textColor } = ROW_EMPHASIS_COLORS[row.emphasis];
  return (
    <Widget.List.Item
      key={row.id}
      id={row.id}
      title=""
      subtitle={{ value: row.text, color: textColor }}
      icon={{ value: { source: row.icon, tintColor: iconTintColor }, tooltip: row.iconTooltip }}
      accessories={createClockAccessories(row.clockTooltip)}
      actions={renderActionPanel(row.actions)}
    />
  );
}

function PodsStatusCard({ card }: { card: Card }) {
  return (
    <Widget.List layout="rows" isLoading={false} actions={renderActionPanel(card.actions)}>
      {listCardRows(card).map(renderCardRow)}
    </Widget.List>
  );
}

// Most store writes leave the card as it was, such as a read that confirms the same state. Raycast warns about,
// and may end, a widget that sends it many renders without changes, so the card renders only when it changes.
const MemoizedPodsStatusCard = memo(
  PodsStatusCard,
  (previous, next) => JSON.stringify(previous.card) === JSON.stringify(next.card),
);

export default function PodsStatusWidget() {
  const store = useConfirmedStateStore();
  const isRefreshPodsStatusTurnedOff = useStatusRefreshRequest();
  const [isCliInstalledOnFirstRender] = useState(isCliInstalled);
  const card = mapConfirmedStateToCard({
    store,
    isRefreshPodsStatusTurnedOff,
    isCliInstalled: isCliInstalledOnFirstRender,
    nowEpochMilliseconds: Date.now(),
  });
  return <MemoizedPodsStatusCard card={card} />;
}
