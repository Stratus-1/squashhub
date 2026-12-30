import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TournamentInviteActions } from "@/components/TournamentInviteActions";
import { clearPendingYocoSession } from "@/lib/yoco-native-checkout";
import type { UnfinishedEntry } from "@/lib/tournaments/member-agenda";

/** Which accepted entry is open. Someone back from Yoco gets the window again, because it checks that payment. Other payments the server settles by itself: a window with Pay in it would ask for the fee again. */
export function useEntryToFinish() {
  const [params] = useSearchParams();
  const [back] = useState(() => params.get("ctx") === "tournament" && (params.has("yoco_session") || params.has("yoco_cancelled")) ? params.get("yoco_registration") : null);
  // The payment is in the address now. Remembered as well, it would call the next entry this member opens paid.
  useEffect(() => { const paid = params.get("yoco_session"); if (paid) clearPendingYocoSession(paid); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return useState<string | null>(back);
}

/** Pay the entry fee, pick a partner or withdraw: what the row on Home opens. */
export function EntryToFinish({ entries, open, onOpen }: { entries: UnfinishedEntry[]; open: string | null; onOpen: (id: string | null) => void }) {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const entry = entries.find((one) => one.id === open);
  const close = () => {
    onOpen(null);
    if (params.has("ctx")) { [...params.keys()].filter((key) => key === "ctx" || key.startsWith("yoco_")).forEach((key) => params.delete(key)); setParams(params, { replace: true }); }
    ["dashboard-tournament-invites", "member-home-tournaments"].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  };
  return (
    <Dialog open={!!entry} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Your entry</DialogTitle>
          <DialogDescription>{entry?.todo || "You’ve entered"}</DialogDescription>
        </DialogHeader>
        {entry && <TournamentInviteActions champId={entry.champId} registrationId={entry.id} onResolved={close} className="border-0 bg-transparent p-0 shadow-none" />}
      </DialogContent>
    </Dialog>
  );
}
