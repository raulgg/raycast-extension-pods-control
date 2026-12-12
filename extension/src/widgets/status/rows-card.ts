import { createDeviceRow } from "./device-row";
import type { CardAction, FeatureRow, RowsCard } from "./card-model";

/**
 * The card's actions: the first feature row's first action (the primary action, run on Enter), Toggle
 * Conversation Awareness when that row can be changed, Refresh Pods Status or Open Extension Settings unless
 * it's already there, then Open Bluetooth Settings. The card's panel holds every action, so ⌘K on the card reaches each one.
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

export function createRowsCard(
  chosenDeviceName: string | null,
  featureRows: FeatureRow[],
  refreshPodsStatusOrSettingsAction: CardAction,
): RowsCard {
  return {
    kind: "rows",
    deviceRow: createDeviceRow(chosenDeviceName, refreshPodsStatusOrSettingsAction),
    featureRows,
    actions: orderCardActions(featureRows, refreshPodsStatusOrSettingsAction),
  };
}
