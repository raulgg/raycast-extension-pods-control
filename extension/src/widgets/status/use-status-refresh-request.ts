import { useEffect, useState } from "react";
import { readStatusRecord } from "../../confirmed-state/read";
import { requestStatusRefreshForWidgetRefresh, type StatusRefreshRequestOutcome } from "./status-refresh-request";

type StatusRefreshRequestState = "pending" | StatusRefreshRequestOutcome;

export function useStatusRefreshRequest(onRequestSettled: () => void): StatusRefreshRequestState {
  const [requestState, setRequestState] = useState<StatusRefreshRequestState>("pending");
  useEffect(() => {
    // The card can show the last confirmed state without waiting for a status refresh.
    void requestStatusRefreshForWidgetRefresh(readStatusRecord(), Date.now()).then((requestOutcome) => {
      onRequestSettled();
      setRequestState(requestOutcome);
    });
  }, []);
  return requestState;
}
