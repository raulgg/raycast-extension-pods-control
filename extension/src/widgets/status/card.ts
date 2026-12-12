import { chooseDeviceName } from "./device-row";
import { chooseCliMissingNotReadYetOrConnectionCard, createNoValueToShowCard } from "./empty-cards";
import { createFeatureRows, showsNoValue } from "./feature-rows";
import { hasLatestReadFinishedRecently } from "./recent-read";
import { createRowsCard } from "./rows-card";
import type { Card, CardAction, CardSourceFacts } from "./card-model";

/** Refresh Pods Status, or Open Extension Settings when this widget refresh found it turned off. */
function selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff: boolean): CardAction {
  return isRefreshPodsStatusTurnedOff ? "open-extension-settings" : "refresh-pods-status";
}

/** Map the last confirmed state to what the Pods Status widget's card shows. */
export function mapConfirmedStateToCard(cardSourceFacts: CardSourceFacts): Card {
  const { store, isRefreshPodsStatusTurnedOff, nowEpochMilliseconds } = cardSourceFacts;
  const refreshPodsStatusOrSettingsAction = selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff);

  const emptyCard = chooseCliMissingNotReadYetOrConnectionCard(cardSourceFacts, refreshPodsStatusOrSettingsAction);
  if (emptyCard !== null) return emptyCard;

  const chosenDeviceName = chooseDeviceName(store);
  const featureRows = createFeatureRows(store, {
    refreshPodsStatusOrSettingsAction,
    isOutdatedWhileRefreshPodsStatusIsTurnedOff:
      isRefreshPodsStatusTurnedOff && !hasLatestReadFinishedRecently(store, nowEpochMilliseconds),
    chosenDeviceName,
  });
  if (featureRows.every(showsNoValue)) {
    return createNoValueToShowCard(chosenDeviceName, refreshPodsStatusOrSettingsAction);
  }
  return createRowsCard(chosenDeviceName, featureRows, refreshPodsStatusOrSettingsAction);
}
