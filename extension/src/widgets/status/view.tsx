import { useState } from "react";
import { isCliInstalled } from "../../cli/discovery";
import { mapConfirmedStateToCard } from "./card";
import { MemoizedPodsStatusCard } from "./card-view";
import { useStatusRecord } from "./use-status-record";
import { useStatusRefreshRequest } from "./use-status-refresh-request";

export default function PodsStatusWidget() {
  const { statusRecord, rereadStatusRecord } = useStatusRecord();
  // The folder watch can report a write after the request settles.
  const statusRefreshRequestState = useStatusRefreshRequest(rereadStatusRecord);
  const [isCliInstalledOnFirstRender] = useState(isCliInstalled);
  const card = mapConfirmedStateToCard({
    statusRecord,
    isStatusRefreshRequestPending: statusRefreshRequestState === "pending",
    isRefreshPodsStatusTurnedOff: statusRefreshRequestState === "refresh-pods-status-turned-off",
    isCliInstalled: isCliInstalledOnFirstRender,
    nowEpochMilliseconds: Date.now(),
  });
  return <MemoizedPodsStatusCard card={card} />;
}
