import { mkdirSync, watch } from "fs";
import { Action, ActionPanel, environment, openExtensionPreferences, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { isCliInstalled } from "../../cli/discovery";
import {
  CONFIRMED_STATE_FILE_NAME,
  readConfirmedStateStore,
  type ConfirmedStateStore,
} from "../../confirmed-state/read";
import { mapConfirmedStateToCard, type CardAction } from "./card";
import {
  COMMAND_ACTION_LAUNCHES,
  launchCommandFromAction,
  openBluetoothSettings,
  requestStatusRefreshForWidgetRefresh,
} from "./launches";

const CARD_ACTION_TITLES: Record<CardAction, string> = {
  "cycle-listening-mode": COMMAND_ACTION_LAUNCHES["cycle-listening-mode"].commandTitle,
  "toggle-conversation-awareness": COMMAND_ACTION_LAUNCHES["toggle-conversation-awareness"].commandTitle,
  "refresh-pods-status": COMMAND_ACTION_LAUNCHES["refresh-pods-status"].commandTitle,
  "manage-cli": COMMAND_ACTION_LAUNCHES["manage-cli"].commandTitle,
  "open-extension-settings": "Open Extension Settings",
  "open-bluetooth-settings": "Open Bluetooth Settings",
};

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
    void requestStatusRefreshForWidgetRefresh(readConfirmedStateStore(), Date.now()).then((result) => {
      if (result === "refresh-pods-status-turned-off") setIsRefreshPodsStatusTurnedOff(true);
    });
  }, []);
  return isRefreshPodsStatusTurnedOff;
}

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

  return (
    <Widget.Stats isLoading={false} actions={renderActionPanel(card.actions)}>
      {card.kind === "empty" ? (
        <Widget.EmptyState title={card.title} subtitle={card.subtitle ?? undefined} />
      ) : (
        card.stats.map((stat) => (
          <Widget.Stats.Item
            key={stat.id}
            id={stat.id}
            title={stat.title}
            value={stat.value}
            isStale={stat.isStale}
            tooltip={stat.tooltip ?? undefined}
            actions={renderActionPanel(stat.actions)}
          />
        ))
      )}
    </Widget.Stats>
  );
}
