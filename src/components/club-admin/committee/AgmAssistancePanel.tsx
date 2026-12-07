import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, LockOpen, Pencil, Vote } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { meetingLine } from "@/lib/agm/ballot";
import { cleanAgenda } from "@/lib/agm/agenda";
import { AgmMeetingCard } from "@/components/club-admin/comms/AgmMeetingCard";
import { MinutesPanel } from "./MinutesPanel";
import { AgendaPreviewButton } from "./AgendaPreviewButton";
import { AgendaReadView } from "./AgendaReadView";
import type { MeetingContext } from "./CommitteeAssistanceTab";

const db = supabase as any;
const STATUS: Record<string, string> = { draft: "Being prepared", open: "Invitations sent", completed: "Held" };

/** AGM meeting details, agenda, reports and minutes. Invitations, nominations and voting stay in Member Communications. */
export function AgmAssistancePanel({ clubId, clubName, ctx }: { clubId: string; clubName: string; ctx: MeetingContext }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: agms = [], isLoading } = useQuery({
    queryKey: ["meeting-agm-list", clubId],
    queryFn: async () => {
      const { data, error } = await db.rpc("meeting_agm_list", { p_club: clubId });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const agm = agms.find((a) => a.id === selectedId) ?? null;
  // The full AGM record (needed to edit the meeting) is readable only by AGM managers.
  const { data: ballot } = useQuery({
    queryKey: ["agm-ballots", clubId, "one", selectedId],
    enabled: !!agm?.can_edit,
    queryFn: async () => (await db.from("agm_ballots").select("*").eq("id", selectedId).maybeSingle()).data ?? null,
  });

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <p className="text-sm font-semibold flex items-center gap-1.5"><Vote className="w-4 h-4 text-primary" />Annual General Meetings</p>
          <Button size="sm" variant="outline" asChild><Link to="/club-admin?tab=comms">Invitations, nominations &amp; voting</Link></Button>
        </div>
        {!isLoading && !agms.length && <p className="text-xs text-muted-foreground py-4 text-center">No AGM yet. Start one under Member Communications → AGM process; its meeting, agenda and minutes then appear here.</p>}
        <div className="space-y-1">
          {agms.map((a) => (
            <button key={a.id} type="button" onClick={() => setSelectedId(a.id)}
              className={`w-full text-left flex items-center gap-2 p-2 rounded border ${a.id === selectedId ? "border-primary" : "border-border"}`}>
              <span className="flex-1 text-sm truncate">{a.title}</span>
              <span className="text-[11px] text-muted-foreground hidden sm:inline">{meetingLine(a.meeting_at, a.meeting_venue) || "Date not set"}</span>
              <Badge variant="secondary" className="text-[10px]">{STATUS[a.status] ?? a.status}</Badge>
            </button>
          ))}
        </div>
      </Card>

      {agm && (
        <>
          <AgmCard key={`m-${agm.id}`} clubId={clubId} canReopen={ctx.can_sign} agm={agm} ballot={agm.can_edit ? ballot : null} />
          <MinutesPanel key={`min-${agm.id}`} clubId={clubId} clubName={clubName} kind="agm" ctx={ctx} ballotId={agm.id}
            title={agm.title} meetingAt={agm.meeting_at} venue={agm.meeting_venue} agenda={agm.agenda ?? []} documents={agm.documents ?? []} />
        </>
      )}
    </div>
  );
}

/** The AGM reads like the agenda itself; Edit opens the fields, and a finalised agenda stays read-only. */
function AgmCard({ agm, ballot, clubId, canReopen }: { agm: any; ballot: any | null; clubId: string; canReopen: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Editors see their own up-to-date record; everyone else the committee's summary.
  const src = ballot ?? agm;
  const agenda = cleanAgenda(src.agenda);
  const final = !!src.agenda_finalized_at;
  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: ["agm-ballots", clubId] }), qc.invalidateQueries({ queryKey: ["meeting-agm-list", clubId] })]);

  if (editing && ballot) return (
    <div className="space-y-2">
      <AgmMeetingCard key={`m-${ballot.id}`} clubId={clubId} ballot={ballot} />
      <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => { setEditing(false); void reload(); }}>Done editing</Button></div>
    </div>
  );
  const finalise = async () => {
    if (!window.confirm("Finalise this agenda? Do this once the agenda is finished and sent out. After that the agenda points can only be read, not changed.")) return;
    setBusy(true);
    const { error } = await db.rpc("agm_finalize_agenda", { p_ballot_id: ballot.id });
    setBusy(false);
    if (error) { toast({ title: "Could not finalise the agenda", description: error.message, variant: "destructive" }); return; }
    await reload();
    toast({ title: "Agenda finalised", description: "It can now only be read." });
  };
  const reopen = async () => {
    if (!window.confirm("Reopen this agenda for editing? The reopening is recorded, and the agenda must be finalised again afterwards.")) return;
    setBusy(true);
    const { error } = await db.rpc("agm_reopen_agenda", { p_ballot_id: ballot.id });
    setBusy(false);
    if (error) { toast({ title: "Could not reopen the agenda", description: error.message, variant: "destructive" }); return; }
    await reload();
    toast({ title: "Agenda reopened", description: "It can be edited again." });
  };
  return (
    <Card className="p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold flex-1">{src.title}</p>
        {final && <Badge className="text-[10px]"><Lock className="w-3 h-3 mr-1" />Agenda final</Badge>}
        <AgendaPreviewButton clubId={clubId} title={src.title} meeting={meetingLine(src.meeting_at, src.meeting_venue)} items={agenda} documents={src.documents ?? []} />
        {ballot && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(true)} disabled={busy}><Pencil className="w-3.5 h-3.5 mr-1" />{final ? "Edit meeting details" : "Edit"}</Button>}
        {ballot && !final && <Button size="sm" className="h-7 text-xs" onClick={finalise} disabled={busy || !agenda.length}><Lock className="w-3.5 h-3.5 mr-1" />Finalise agenda</Button>}
        {ballot && final && canReopen && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reopen} disabled={busy}><LockOpen className="w-3.5 h-3.5 mr-1" />Reopen agenda</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{meetingLine(src.meeting_at, src.meeting_venue) || "Meeting date not set"}{agm.status === "completed" ? " · This AGM has been held; its meeting details can no longer be changed." : ""}</p>
      <AgendaReadView items={agenda} documents={src.documents ?? []}
        emptyText="No agenda was saved for this AGM. Generated minutes start from the standard AGM points, which you can change." />
      {final && <p className="text-[11px] text-muted-foreground">The agenda is final and can only be read; only the Chairman can reopen it.</p>}
    </Card>
  );
}
