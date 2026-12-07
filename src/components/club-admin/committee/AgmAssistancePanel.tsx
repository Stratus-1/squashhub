import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileText, Vote } from "lucide-react";
import { meetingLine } from "@/lib/agm/ballot";
import { cleanAgenda, splitAgendaDocuments } from "@/lib/agm/agenda";
import { AgmMeetingCard } from "@/components/club-admin/comms/AgmMeetingCard";
import { MinutesPanel } from "./MinutesPanel";
import { AgendaPreviewButton } from "./AgendaPreviewButton";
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
          {agm.can_edit && ballot
            ? <AgmMeetingCard key={`m-${ballot.id}`} clubId={clubId} ballot={ballot} />
            : <AgmSummary agm={agm} clubId={clubId} />}
          <MinutesPanel key={`min-${agm.id}`} clubId={clubId} clubName={clubName} kind="agm" ctx={ctx} ballotId={agm.id}
            title={agm.title} meetingAt={agm.meeting_at} venue={agm.meeting_venue} agenda={agm.agenda ?? []} documents={agm.documents ?? []} />
        </>
      )}
    </div>
  );
}

function AgmSummary({ agm, clubId }: { agm: any; clubId: string }) {
  const agenda = cleanAgenda(agm.agenda);
  const { byItem, other } = splitAgendaDocuments(agenda, agm.documents ?? []);
  const file = (d: { name: string; path: string }) => <span key={d.path} className="flex items-center gap-1.5 text-xs"><FileText className="w-3.5 h-3.5 text-primary shrink-0" />{d.name}</span>;
  return (
    <Card className="p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold flex-1">{agm.title}</p>
        <AgendaPreviewButton clubId={clubId} title={agm.title} meeting={meetingLine(agm.meeting_at, agm.meeting_venue)} items={agenda} documents={agm.documents ?? []} /></div>
      <p className="text-xs text-muted-foreground">{meetingLine(agm.meeting_at, agm.meeting_venue) || "Meeting date not set"}{agm.status === "completed" ? " · This AGM has been held; its meeting details can no longer be changed." : ""}</p>
      {agenda.length
        ? <ol className="list-decimal pl-5 space-y-1 text-xs">{agenda.map((a) => <li key={a.id}>{a.title}{a.note ? <span className="text-muted-foreground"> ({a.note})</span> : null}<div className="space-y-0.5">{(byItem[a.id] ?? []).map(file)}</div></li>)}</ol>
        : <p className="text-xs text-muted-foreground">No agenda was saved for this AGM. Generated minutes start from the standard AGM points, which you can change.</p>}
      {!!other.length && <div className="space-y-0.5">{other.map(file)}</div>}
    </Card>
  );
}
