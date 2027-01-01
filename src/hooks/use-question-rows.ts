import { useCallback, useState } from "react";
import type { MemberInvite } from "@/lib/member-invites";

/** The questions on screen and what was answered. An answered one stays, to say what you answered. */
export function useQuestionRows(/** Rejects when the answer was not saved, and gives false when a page opens to answer there: the question then stays. */ onAnswer: (invite: MemberInvite, yes: boolean) => Promise<void | false>) {
  const [rows, setRows] = useState<MemberInvite[]>([]);
  const [said, setSaid] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  return {
    rows, said, busy, sure, setSure,
    waiting: rows.filter((invite) => !(invite.id in said)),
    start: useCallback((invites: MemberInvite[]) => { setSaid({}); setSure(null); setRows(invites); }, []),
    /** Events, tournaments and league load apart: what comes in later joins the list. */
    join: useCallback((invites: MemberInvite[]) => setRows((all) => {
      const late = invites.filter((invite) => !all.some((row) => row.id === invite.id));
      return late.length ? [...all, ...late] : all;
    }), []),
    answer: async (invite: MemberInvite, yes: boolean) => {
      setBusy(true);
      try {
        if (await onAnswer(invite, yes) !== false) setSaid((all) => ({ ...all, [invite.id]: yes }));
      } catch { /* the message is already on screen, and the question stays */ } finally { setBusy(false); }
    },
  };
}
