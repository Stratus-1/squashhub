import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { CalendarDays, Lock, LockOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { meetingLine } from "@/lib/agm/ballot";
import { cleanAgenda, splitAgendaDocuments, type AgendaItem } from "@/lib/agm/agenda";
import { buildAgmAgendaPdf } from "@/lib/agm/agenda-pdf";
import { committeeAgenda, type MeetingDoc } from "@/lib/meetings/minutes";
import { AgmAgendaEditor } from "@/components/club-admin/comms/AgmAgendaEditor";
import { MinutesPanel } from "./MinutesPanel";
import { PdfPreviewDialog } from "./PdfPreviewDialog";
import { AgendaPreviewButton } from "./AgendaPreviewButton";
import { AgendaReadView } from "./AgendaReadView";
import { useClubLetterhead } from "@/hooks/useClubLetterhead";
import type { MeetingContext } from "./CommitteeAssistanceTab";

const db = supabase as any;
const BUCKET = "club-meetings";
const STATE: Record<string, string> = { none: "Scheduled", draft: "Minutes in draft", awaiting_signature: "Awaiting signature", signed: "Signed" };

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export async function openMeetingFile(path: string) {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  else toast({ title: "Could not open the file", variant: "destructive" });
}

/** Committee meetings: schedule with an agenda and files per point, then the minutes. */
export function CommitteeMeetingsPanel({ clubId, clubName, ctx }: { clubId: string; clubName: string; ctx: MeetingContext }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const { data: meetings = [], isLoading } = useQuery({
    queryKey: ["club-meetings", clubId],
    queryFn: async () => {
      const [{ data: rows, error }, { data: mins, error: me }] = await Promise.all([
        db.from("club_meetings").select("*").eq("club_id", clubId).order("meeting_at", { ascending: false, nullsFirst: true }),
        db.from("club_meeting_minutes").select("meeting_id,status").eq("club_id", clubId).not("meeting_id", "is", null),
      ]);
      if (error) throw error;
      if (me) throw me;
      const state = new Map((mins ?? []).map((m: any) => [m.meeting_id, m.status]));
      return (rows ?? []).map((r: any) => ({ ...r, minutes_state: state.get(r.id) ?? "none" })) as any[];
    },
  });
  const meeting = meetings.find((m) => m.id === selectedId) ?? null;

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-sm font-semibold flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-primary" />Committee meetings</p>
          {ctx.can_manage && <Button size="sm" onClick={() => { setSelectedId(null); setCreating(true); }}><Plus className="w-3.5 h-3.5 mr-1" />Schedule meeting</Button>}
        </div>
        {!isLoading && !meetings.length && <p className="text-xs text-muted-foreground py-4 text-center">No committee meetings yet.{ctx.can_manage ? " Schedule one with a proposed agenda." : ""}</p>}
        <div className="space-y-1">
          {meetings.map((m) => (
            <button key={m.id} type="button" onClick={() => { setCreating(false); setSelectedId(m.id); }}
              className={`w-full text-left flex items-center gap-2 p-2 rounded border ${m.id === selectedId ? "border-primary" : "border-border"}`}>
              <span className="flex-1 text-sm truncate">{m.title}</span>
              <span className="text-[11px] text-muted-foreground hidden sm:inline">{meetingLine(m.meeting_at, m.venue) || "Date not set"}</span>
              <Badge variant={m.minutes_state === "signed" ? "default" : "secondary"} className="text-[10px]">{STATE[m.minutes_state]}</Badge>
            </button>
          ))}
        </div>
        {!ctx.can_manage && <p className="text-[11px] text-muted-foreground mt-2">The Secretary, Chairman and club admins schedule meetings and generate the minutes; every committee member can add to the wording until the Chairman signs.</p>}
      </Card>

      {creating && ctx.can_manage && <MeetingEditor key="new" clubId={clubId} meeting={null} onSaved={(id) => { setCreating(false); setSelectedId(id); }} onCancel={() => setCreating(false)} />}
      {meeting && (
        <>
          <MeetingCard key={meeting.id} clubId={clubId} meeting={meeting} canManage={ctx.can_manage} canReopen={ctx.can_sign} onRemoved={() => setSelectedId(null)} />
          <MinutesPanel key={`min-${meeting.id}`} clubId={clubId} clubName={clubName} kind="committee" ctx={ctx} meetingId={meeting.id}
            title={meeting.title} meetingAt={meeting.meeting_at} venue={meeting.venue} agenda={meeting.agenda ?? []} documents={meeting.documents ?? []} />
        </>
      )}
    </div>
  );
}

/** A saved meeting reads like the agenda itself; Edit opens the fields, and a finalised agenda stays read-only. */
function MeetingCard({ clubId, meeting, canManage, canReopen, onRemoved }: { clubId: string; meeting: any; canManage: boolean; canReopen: boolean; onRemoved: () => void }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const agenda = cleanAgenda(meeting.agenda);
  const final = !!meeting.agenda_finalized_at;
  const open = canManage && !final && meeting.minutes_state !== "signed";
  if (editing && open) return <MeetingEditor clubId={clubId} meeting={meeting} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} onRemoved={onRemoved} />;

  const finalise = async () => {
    if (!window.confirm("Finalise this agenda? Do this once the agenda is finished and sent out. After that the meeting details and agenda can only be read, not changed.")) return;
    setBusy(true);
    const { error } = await db.rpc("meeting_finalize_agenda", { p_id: meeting.id });
    setBusy(false);
    if (error) { toast({ title: "Could not finalise the agenda", description: error.message, variant: "destructive" }); return; }
    await qc.invalidateQueries({ queryKey: ["club-meetings", clubId] });
    toast({ title: "Agenda finalised", description: "It can now only be read." });
  };
  const reopen = async () => {
    if (!window.confirm("Reopen this agenda for editing? The reopening is recorded, and the agenda must be finalised again afterwards.")) return;
    setBusy(true);
    const { error } = await db.rpc("meeting_reopen_agenda", { p_id: meeting.id });
    setBusy(false);
    if (error) { toast({ title: "Could not reopen the agenda", description: error.message, variant: "destructive" }); return; }
    await qc.invalidateQueries({ queryKey: ["club-meetings", clubId] });
    toast({ title: "Agenda reopened", description: "It can be edited again." });
  };
  return (
    <Card className="p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold flex-1">{meeting.title}</p>
        {final ? <Badge className="text-[10px]"><Lock className="w-3 h-3 mr-1" />Agenda final</Badge> : <Badge variant="secondary" className="text-[10px]">Agenda in draft</Badge>}
        <AgendaPreviewButton clubId={clubId} title={meeting.title} meeting={meetingLine(meeting.meeting_at, meeting.venue)} items={agenda} documents={meeting.documents ?? []} />
        {open && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(true)} disabled={busy}><Pencil className="w-3.5 h-3.5 mr-1" />Edit</Button>}
        {open && <Button size="sm" className="h-7 text-xs" onClick={finalise} disabled={busy || !agenda.length}><Lock className="w-3.5 h-3.5 mr-1" />Finalise agenda</Button>}
        {final && canReopen && meeting.minutes_state !== "signed" && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reopen} disabled={busy}><LockOpen className="w-3.5 h-3.5 mr-1" />Reopen agenda</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{meetingLine(meeting.meeting_at, meeting.venue) || "Date not set"}</p>
      <AgendaReadView items={agenda} documents={meeting.documents ?? []} onOpenDoc={(d) => openMeetingFile(d.path)} />
      {final && <p className="text-[11px] text-muted-foreground">Finalised on {new Date(meeting.agenda_finalized_at).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}. The meeting details and agenda can only be read; only the Chairman can reopen them.</p>}
    </Card>
  );
}

function MeetingEditor({ clubId, meeting, onSaved, onCancel, onRemoved }: {
  clubId: string; meeting: any | null; onSaved: (id: string) => void; onCancel?: () => void; onRemoved?: () => void;
}) {
  const qc = useQueryClient();
  const folder = useRef<string>(meeting?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState<string>(meeting?.title ?? "Committee meeting");
  const [meetingAt, setMeetingAt] = useState(toLocalInput(meeting?.meeting_at ?? null));
  const [venue, setVenue] = useState<string>(meeting?.venue ?? "");
  const [agenda, setAgenda] = useState<AgendaItem[]>(meeting ? (Array.isArray(meeting.agenda) ? meeting.agenda : []) : committeeAgenda());
  const [docs, setDocs] = useState<MeetingDoc[]>(meeting?.documents ?? []);
  const [busy, setBusy] = useState(false);
  const { byItem } = splitAgendaDocuments(agenda, docs);

  const persist = async (nextDocs: MeetingDoc[]) => {
    const cleaned = cleanAgenda(agenda);
    const { data, error } = await db.rpc("meeting_save", {
      p_club: clubId, p_id: meeting?.id ?? null, p_title: title, p_meeting_at: meetingAt ? new Date(meetingAt).toISOString() : null,
      p_venue: venue, p_agenda: cleaned, p_documents: nextDocs,
    });
    if (error) throw error;
    setAgenda(cleaned);
    await qc.invalidateQueries({ queryKey: ["club-meetings", clubId] });
    return data as string;
  };
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); }
    catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };

  const attach = (itemId: string, files: FileList | null) => run(async () => {
    const added: MeetingDoc[] = [];
    for (const f of Array.from(files ?? [])) {
      const path = `${clubId}/files/${folder.current}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined });
      if (error) throw error;
      added.push({ name: f.name, path, item: itemId });
    }
    const next = [...docs, ...added];
    // A meeting that already exists is saved at once; a new one keeps the files until it is saved.
    if (meeting) await persist(next);
    setDocs(next);
  }, "File added to the agenda point");

  const removeDoc = (d: MeetingDoc) => run(async () => {
    const next = docs.filter((x) => x.path !== d.path);
    if (meeting) await persist(next);
    setDocs(next);
    await supabase.storage.from(BUCKET).remove([d.path]);
  }, "File removed");

  const save = () => run(async () => { onSaved(await persist(docs)); }, meeting ? "Meeting saved" : "Meeting scheduled");

  const remove = () => {
    if (!meeting || !window.confirm("Remove this meeting, its agenda and any unsigned minutes?")) return;
    void run(async () => {
      const { error } = await db.rpc("meeting_delete", { p_id: meeting.id });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["club-meetings", clubId] });
      onRemoved?.();
    }, "Meeting removed");
  };

  const [preview, setPreview] = useState(false);
  const head = useClubLetterhead(clubId);
  const agendaPdf = () => buildAgmAgendaPdf({ clubName: head.clubName, logo: head.logo, title: title || "Committee meeting", meeting: meetingLine(meetingAt ? new Date(meetingAt).toISOString() : null, venue), items: agenda, documents: docs });
  const agendaFile = `${(title || "Committee meeting").replace(/[^\w\-]+/g, "_")}_agenda.pdf`;
  const download = () => { agendaPdf().save(agendaFile); };

  return (
    <Card className="p-3 space-y-3">
      <p className="text-sm font-semibold">{meeting ? "Meeting and agenda" : "Schedule a committee meeting"}</p>
      <div className="grid sm:grid-cols-3 gap-2">
        <label className="text-xs space-y-1"><span className="text-muted-foreground">Meeting</span>
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Committee meeting" /></label>
        <label className="text-xs space-y-1"><span className="text-muted-foreground">Date & time (your local time)</span>
          <Input type="datetime-local" value={meetingAt} onChange={(e) => setMeetingAt(e.target.value)} /></label>
        <label className="text-xs space-y-1"><span className="text-muted-foreground">Venue</span>
          <Input value={venue} maxLength={200} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Clubhouse" /></label>
      </div>
      <AgmAgendaEditor items={agenda} onChange={setAgenda} docsByItem={byItem as any} onAttach={attach} onRemoveDoc={removeDoc as any}
        onDownload={download} onPreview={head.ready ? () => setPreview(true) : undefined} busy={busy} standard={committeeAgenda} onOpenDoc={(d) => openMeetingFile(d.path)}
        emptyText="No agenda yet. Start with the standard committee points and change them to suit the meeting."
        footnote="Use the paperclip to upload a file under a point (a report, quote or proposal); it forms part of the agenda and is listed under that point in the agenda PDF. Nothing is emailed from here — download the agenda PDF to share it with the committee." />
      <PdfPreviewDialog open={preview} onOpenChange={setPreview} title="Agenda preview" source={() => agendaPdf().output("blob")} fileName={agendaFile} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={save} disabled={busy || !title.trim()}>{meeting ? "Save meeting" : "Schedule meeting"}</Button>
        {onCancel && <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>{meeting ? "Close without saving" : "Cancel"}</Button>}
        {meeting && <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={remove} disabled={busy}><Trash2 className="w-3.5 h-3.5 mr-1" />Remove meeting</Button>}
      </div>
    </Card>
  );
}
