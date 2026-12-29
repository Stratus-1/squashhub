import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient, type Query } from "@tanstack/react-query";

/** Nothing came back at all, as with a lost connection. An answer that says no, such as missing rights, is not that. */
const isCut = (query: Query) => query.isActive() && query.state.data === undefined
  // A phone that knows it is offline doesn't ask at all: the request waits, and never becomes an error.
  && (query.state.fetchStatus === "paused" || (query.state.status === "error"
    && /failed to fetch|load failed|networkerror/i.test(String((query.state.error as { message?: string } | null)?.message))));

/** On a page that couldn't get its data: without this it says "No tournaments yet" to somebody who only has no signal. */
export function NoConnectionRow() {
  const client = useQueryClient();
  const cut = useSyncExternalStore(
    useCallback((changed: () => void) => client.getQueryCache().subscribe(changed), [client]),
    () => client.getQueryCache().getAll().some(isCut),
  );
  if (!cut) return null;
  return (
    <p role="alert" className="member-no-connection">
      <span><b>No connection</b>What you see here is not complete.</span>
      <button type="button" onClick={() => void client.refetchQueries({ predicate: isCut })}>Try again</button>
    </p>
  );
}
