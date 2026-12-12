import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { memo } from "react";
import { CARD_ACTION_TITLES, runCardAction } from "./card-actions";
import type { Card, CardAction, EmptyCardRowId, FeatureRowId, RowEmphasis } from "./card-model";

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

/** Any row of either kind of card, with everything rendering it needs. */
interface RenderableRow {
  id: EmptyCardRowId | FeatureRowId;
  text: string;
  emphasis: RowEmphasis;
  icon: Icon;
  iconTooltip: string;
  clockTooltip: string | null;
  actions: CardAction[];
}

function createRenderableRows(card: Card): RenderableRow[] {
  if (card.kind === "empty") {
    return card.rows.map((row) => ({ ...row, icon: EMPTY_CARD_ROW_ICONS[row.id], clockTooltip: null }));
  }
  return [
    { id: "device", emphasis: "secondary", icon: Icon.Airpods, clockTooltip: null, ...card.deviceRow },
    ...card.featureRows.map((row) => ({ ...row, emphasis: "primary" as const, icon: FEATURE_ROW_ICONS[row.id] })),
  ];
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

// Every row's title is empty and its text is in the subtitle, so all text starts in one column: Raycast keeps
// the title-to-subtitle spacing even for an empty title.
function renderCardRow(row: RenderableRow) {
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
      {createRenderableRows(card).map(renderCardRow)}
    </Widget.List>
  );
}

// Most store writes leave the card as it was, such as a read that confirms the same state. Raycast warns about,
// and may end, a widget that sends it many renders without changes, so the card renders only when it changes.
export const MemoizedPodsStatusCard = memo(
  PodsStatusCard,
  (previous, next) => JSON.stringify(previous.card) === JSON.stringify(next.card),
);
