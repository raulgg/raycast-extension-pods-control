import { chooseCliMissingReadingStatusOrConnectionCard, createNoValueToShowCard } from "./empty-cards";
import { createFeatureRows, showsNoValue } from "./feature-rows";
import { hasLatestReadFinishedRecently } from "./recent-read";
import { createRowsCard } from "./rows-card";
import type { Card, CardAction, CardSourceFacts } from "./card-model";

function selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff: boolean): CardAction {
  return isRefreshPodsStatusTurnedOff ? "open-extension-settings" : "refresh-pods-status";
}

export function mapConfirmedStateToCard(cardSourceFacts: CardSourceFacts): Card {
  const { statusRecord, isRefreshPodsStatusTurnedOff, nowEpochMilliseconds } = cardSourceFacts;
  const refreshPodsStatusOrSettingsAction = selectRefreshPodsStatusOrSettingsAction(isRefreshPodsStatusTurnedOff);

  const emptyCard = chooseCliMissingReadingStatusOrConnectionCard(cardSourceFacts, refreshPodsStatusOrSettingsAction);
  if (emptyCard !== null) return emptyCard;

  if (statusRecord === null) return createNoValueToShowCard(null, refreshPodsStatusOrSettingsAction);

  const { deviceName } = statusRecord;
  const featureRows = createFeatureRows(statusRecord, {
    refreshPodsStatusOrSettingsAction,
    isOutdatedWhileRefreshPodsStatusIsTurnedOff:
      isRefreshPodsStatusTurnedOff && !hasLatestReadFinishedRecently(statusRecord, nowEpochMilliseconds),
    deviceName,
  });
  if (featureRows.every(showsNoValue)) {
    return createNoValueToShowCard(deviceName, refreshPodsStatusOrSettingsAction);
  }
  return createRowsCard(deviceName, featureRows, refreshPodsStatusOrSettingsAction);
}
