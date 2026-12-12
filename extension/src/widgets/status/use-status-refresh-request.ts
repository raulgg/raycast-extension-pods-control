import { useEffect, useState } from "react";
import { readConfirmedStateStore } from "../../confirmed-state/read";
import { requestStatusRefreshForWidgetRefresh } from "./status-refresh-request";

/** Requests a status refresh after the first finished render, and reports whether Refresh Pods Status is turned off. */
export function useStatusRefreshRequest(): boolean {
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
