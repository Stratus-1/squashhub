import { useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { CornerDownRight, CornerUpLeft, Download, Eye, FileSignature, FileText, GripVertical, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { meetingLine } from "@/lib/agm/ballot";
import type { AgendaItem } from "@/lib/agm/agenda";
import {
  DRAFT_AGM_LABEL, DRAFT_LABEL, addSubPoint, applyRecordingDraft, reorderSections, toggleSectionSub, minutesDocumentTitle, minutesNotReady, minutesNumbers, normaliseMinutes, prefillMinutes,
  type MeetingDoc, type MeetingKind, type MinutesContent, type RecordingDraftLine,
} from "@/lib/meetings/minutes";
import { buildMinutesPdf } from "@/lib/meetings/minutes-pdf";
import { SignaturePad, dataUrlToBlob, type SignatureValue } from "@/components/club-admin/approvals/SignaturePad";
import { RecordingsCard } from "./RecordingsCard";
import { PointVoiceNote } from "./PointVoiceNote";
import { DraftMinutesEmail } from "./DraftMinutesEmail";
import { PdfPreviewDialog } from "./PdfPreviewDialog";
import { useClubLetterhead } from "@/hooks/useClubLetterhead";
import type { MeetingContext } from "./CommitteeAssistanceTab";

const db = supabase as any;
const fileSafe = (s: string) => s.replace(/[^\w\-]+/g, "_").slice(0, 80) || "minutes";
const longDate = (d: string | Date) => format(new Date(d), "d MMMM yyyy");

type Props = {
  clubId: string; clubName: string; kind: MeetingKind; ctx: MeetingContext; meetingId?: string; ballotId?: string;
  title: string; meetingAt: string | null; venue: string | null; agenda: AgendaItem[]; documents: MeetingDoc[];
};

/** Minutes of one meeting: generate from the agenda, edit, sign (Chairman) and file in Documents. */
export function MinutesPanel(props: Props) {
  const { clubId, kind, ctx, meetingId, ballotId } = props;
  const qc = useQueryClient();
  const key = ["meeting-minutes", meetingId ?? ballotId];
  const [busy, setBusy] = useState(false);
  const { data: row, isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("club_meeting_minutes").select("*").eq(meetingId ? "meeting_id" : "agm_ballot_id", meetingId ?? ballotId).maybeSingle();
      if (error) throw error;
      return data as any | null;
    },
  });
  const refresh = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: ["club-meetings", clubId] })]);
  };

  const [openEditor, setOpenEditor] = useState(false);
  const generate = async () => {
    setBusy(true);
    try {
      const content = prefillMinutes({ kind, clubName: props.clubName, title: props.title, meetingLine: meetingLine(props.meetingAt, props.venue), agenda: props.agenda, documents: props.documents });
      const { error } = await db.rpc("meeting_minutes_save", { p_club: clubId, p_meeting: meetingId ?? null, p_ballot: ballotId ?? null, p_content: content, p_members_visible: null, p_approved_on: null });
      if (error) throw error;
      setOpenEditor(true);
      await refresh();
      toast({ title: "Minutes generated", description: "Each agenda point has its own section — add the discussion and decisions." });
    } catch (e: any) { toast({ title: "Could not generate the minutes", description: e.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };

  if (isLoading) return null;
  if (!row) {
    return (
      <Card className="p-3 flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold flex items-center gap-1.5 flex-1"><FileText className="w-4 h-4 text-primary" />Minutes of the meeting</p>
        {ctx.can_manage
          ? <Button size="sm" onClick={generate} disabled={busy}>Generate minutes of meeting</Button>
          : <p className="text-xs text-muted-foreground">No minutes yet.</p>}
        <p className="w-full text-[11px] text-muted-foreground">The minutes start from the agenda points and their files. The secretary writes the wording; once the Chairman signs online they are the final approved minutes.</p>
      </Card>
    );
  }
  return row.status === "signed"
    ? <SignedMinutes {...props} row={row} />
    : <MinutesEditor key={row.id} {...props} row={row} refresh={refresh} startEditing={openEditor} />;
}

function MinutesText({ content }: { content: MinutesContent }) {
  const numbers = minutesNumbers(content.sections);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-sm font-semibold">{content.heading}</p>
      {content.meetingLine && <p className="text-muted-foreground">{content.meetingLine}</p>}
      {content.attendance && <p><span className="font-semibold">Present: </span><span className="whitespace-pre-wrap">{content.attendance}</span></p>}
      {content.apologies && <p><span className="font-semibold">Apologies: </span><span className="whitespace-pre-wrap">{content.apologies}</span></p>}
      {content.sections.map((s, k) => (
        <div key={s.id} className={s.sub ? "pl-4" : ""}><p className="font-semibold">{numbers[k]}{s.sub ? "" : "."} {s.title}</p>{(s.text || s.sub || !content.sections[k + 1]?.sub) && <p className="whitespace-pre-wrap pl-4 text-muted-foreground">{s.text || "No discussion recorded."}</p>}</div>
      ))}
      {content.closing && <p className="whitespace-pre-wrap">{content.closing}</p>}
    </div>
  );
}

function SignedMinutes({ clubId, ctx, row }: Props & { row: any }) {
  const content = normaliseMinutes(row.content);
  const [preview, setPreview] = useState(false);
  // The filed, signed PDF itself is shown, so the preview is the approved document.
  const signedPdf = async () => {
    const { data: doc } = await db.from("club_documents").select("file_path").eq("id", row.document_id).maybeSingle();
    const { data } = doc?.file_path ? await supabase.storage.from("club-documents").download(doc.file_path) : { data: null };
    if (!data) throw new Error("Could not open the signed minutes");
    return data as Blob;
  };
  return (
    <Card className="p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold flex items-center gap-1.5 flex-1"><Lock className="w-4 h-4 text-primary" />Final approved minutes</p>
        <Badge className="text-[10px]">Signed</Badge>
        <Button size="sm" variant="outline" onClick={() => setPreview(true)}><Eye className="w-3.5 h-3.5 mr-1" />Preview / download signed minutes</Button>
        <PdfPreviewDialog open={preview} onOpenChange={setPreview} title="Final approved minutes" source={signedPdf} fileName={`${fileSafe(content.heading)}.pdf`} />
      </div>
      <p className="text-xs text-muted-foreground">
        Signed electronically by {row.signed_name}, Chairman, on {longDate(row.signed_at)}. These minutes are locked and filed in the club's Documents under "Meeting minutes"
        {row.members_visible ? ", where members can see them." : "; members cannot see them."}
      </p>
      <MinutesText content={content} />
      {ctx.can_manage && <RecordingsCard clubId={clubId} minutesId={row.id} sections={content.sections} readOnly />}
    </Card>
  );
}

function MinutesEditor({ clubId, clubName, kind, ctx, meetingId, ballotId, row, refresh, startEditing }: Props & { row: any; refresh: () => Promise<void>; startEditing?: boolean }) {
  const [editing, setEditing] = useState(!!startEditing);
  // The whole committee may change the wording; only the Secretary, Chairman or an admin manage the rest.
  const canEdit = ctx.can_manage || !!ctx.can_edit_minutes;
  const [content, setContent] = useState<MinutesContent>(() => normaliseMinutes(row.content));
  const [membersVisible, setMembersVisible] = useState<boolean>(!!row.members_visible);
  const [approvedOn, setApprovedOn] = useState<string>(row.approved_on ?? "");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sig, setSig] = useState<SignatureValue>(null);
  const [signing, setSigning] = useState(false);
  const draftLabel = kind === "agm" ? DRAFT_AGM_LABEL : DRAFT_LABEL;
  const edit = (patch: Partial<MinutesContent>) => { setContent((c) => ({ ...c, ...patch })); setDirty(true); };
  const editSection = (id: string, patch: { title?: string; text?: string }) =>
    edit({ sections: content.sections.map((s) => (s.id === id ? { id: s.id, title: patch.title ?? s.title, text: patch.text ?? s.text, ...(patch.text === undefined && s.fromRecording ? { fromRecording: true } : {}), ...(s.sub ? { sub: true } : {}) } : s)) });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const dropped = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) edit({ sections: reorderSections(content.sections, String(e.active.id), String(e.over.id)) });
  };

  const persist = async (next: MinutesContent = content) => {
    const { error } = await db.rpc("meeting_minutes_save", {
      p_club: clubId, p_meeting: meetingId ?? null, p_ballot: ballotId ?? null, p_content: next, p_members_visible: membersVisible, p_approved_on: approvedOn || null,
    });
    if (error) throw error;
    setDirty(false);
  };
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast({ title: ok }); }
    catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };

  const head = useClubLetterhead(clubId);
  const [preview, setPreview] = useState(false);
  const pdf = (opts: { signature?: { dataUrl: string; name: string; signedOn: string } } = {}) => buildMinutesPdf({
    clubName: head.clubName || clubName, logo: head.logo, content, draftLabel: opts.signature ? null : draftLabel, approvedOn: approvedOn ? longDate(approvedOn) : null, signature: opts.signature ?? null,
  });
  const filePdf = async (blob: Blob) => {
    const path = `${clubId}/library/minutes/${row.id}-${crypto.randomUUID()}.pdf`;
    const { error } = await supabase.storage.from("club-documents").upload(path, blob, { contentType: "application/pdf" });
    if (error) throw new Error("Could not file the minutes in Documents");
    return path;
  };

  const setStatus = (status: "draft" | "awaiting_signature") => run(async () => {
    if (status === "awaiting_signature") { const problem = minutesNotReady(content); if (problem) throw new Error(problem); }
    if (dirty) await persist();
    const { error } = await db.rpc("meeting_minutes_set_status", { p_minutes: row.id, p_status: status });
    if (error) throw error;
    await refresh();
  }, status === "awaiting_signature" ? "Ready for the Chairman's signature" : "Back in draft");

  const qc = useQueryClient();
  const [voiceNotes, setVoiceNotes] = useState<string[]>([]);
  const voiceQueued = (id: string) => {
    if (id) setVoiceNotes((v) => [...v, id]);
    void qc.invalidateQueries({ queryKey: ["meeting-recordings", row.id] });
  };
  const applyRecording = async (lines: RecordingDraftLine[], forPoint: boolean) => {
    // A note recorded for one point is wanted there even when wording was already typed: it goes below it.
    const r = applyRecordingDraft(content, lines, { addToTyped: forPoint });
    if (r.filled) { await persist(r.content); setContent(r.content); }
    return { filled: r.filled, skipped: r.skipped };
  };

  const publishDraft = () => run(async () => {
    if (dirty) await persist();
    const blob = pdf().output("blob");
    const path = await filePdf(blob);
    const { error } = await db.rpc("meeting_minutes_publish_draft", {
      p_minutes: row.id, p_title: minutesDocumentTitle(content.heading, true), p_file_path: path, p_file_name: `${fileSafe(content.heading)}_draft.pdf`, p_size_bytes: blob.size,
    });
    if (error) throw error;
    await refresh();
  }, "Draft minutes are in Documents for members");

  const sign = () => {
    const problem = minutesNotReady(content);
    if (problem) { toast({ title: problem, variant: "destructive" }); return; }
    if (!sig || sig.kind !== "image") { toast({ title: "Add your signature first", variant: "destructive" }); return; }
    if (!window.confirm("Sign these minutes? Once signed they are the final approved minutes and can no longer be changed.")) return;
    const dataUrl = sig.dataUrl;
    void run(async () => {
      if (dirty && canEdit) await persist();
      const sigPath = `${clubId}/signatures/${row.id}-${crypto.randomUUID()}.png`;
      const up = await supabase.storage.from("club-meetings").upload(sigPath, await dataUrlToBlob(dataUrl), { contentType: "image/png" });
      if (up.error) throw new Error("Could not save the signature");
      const blob = pdf({ signature: { dataUrl, name: ctx.my_name || "Chairman", signedOn: longDate(new Date()) } }).output("blob");
      const path = await filePdf(blob);
      const { error } = await db.rpc("meeting_minutes_sign", {
        p_minutes: row.id, p_signature_path: sigPath, p_title: minutesDocumentTitle(content.heading, false),
        p_file_path: path, p_file_name: `${fileSafe(content.heading)}.pdf`, p_size_bytes: blob.size,
      });
      if (error) throw error;
      await refresh();
    }, "Minutes signed — these are now the final approved minutes");
  };

  const awaiting = row.status === "awaiting_signature";
  const numbers = minutesNumbers(content.sections);
  return (
    <Card className="p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold flex items-center gap-1.5 flex-1"><FileText className="w-4 h-4 text-primary" />Minutes of the meeting</p>
        <Badge variant="secondary" className="text-[10px]">{awaiting ? "Awaiting signature" : "Draft"}</Badge>
        <Button size="sm" variant="outline" disabled={!head.ready} onClick={() => setPreview(true)}><Eye className="w-3.5 h-3.5 mr-1" />Preview</Button>
        <PdfPreviewDialog open={preview} onOpenChange={setPreview} title="Minutes preview" source={() => pdf().output("blob")} fileName={`${fileSafe(content.heading)}_draft.pdf`} />
        <Button size="sm" variant="outline" disabled={!head.ready} onClick={() => pdf().save(`${fileSafe(content.heading)}_draft.pdf`)}><Download className="w-3.5 h-3.5 mr-1" />Draft PDF</Button>
        {canEdit && !editing && <Button size="sm" onClick={() => setEditing(true)} disabled={busy}><Pencil className="w-3.5 h-3.5 mr-1" />Edit minutes</Button>}
      </div>

      {!canEdit || !editing ? <MinutesText content={content} /> : (
        <div className="space-y-2">
          <label className="text-xs space-y-1 block"><span className="text-muted-foreground">Heading</span>
            <Input value={content.heading} maxLength={200} onChange={(e) => edit({ heading: e.target.value })} /></label>
          <label className="text-xs space-y-1 block"><span className="text-muted-foreground">Date, time and venue</span>
            <Input value={content.meetingLine} maxLength={300} onChange={(e) => edit({ meetingLine: e.target.value })} /></label>
          <div className="grid sm:grid-cols-2 gap-2">
            <label className="text-xs space-y-1 block"><span className="text-muted-foreground">Present</span>
              <Textarea rows={2} value={content.attendance} onChange={(e) => edit({ attendance: e.target.value })} placeholder="Names of those present, or refer to the attendance register" /></label>
            <label className="text-xs space-y-1 block"><span className="text-muted-foreground">Apologies</span>
              <Textarea rows={2} value={content.apologies} onChange={(e) => edit({ apologies: e.target.value })} /></label>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dropped}>
          <SortableContext items={content.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          {content.sections.map((s, k) => (
            <SortablePoint key={s.id} id={s.id} sub={!!s.sub} number={numbers[k]}>{(handle) => (<>
              <div className="flex items-center gap-1.5">
                {handle}
                <span className="w-7 text-xs text-muted-foreground text-right shrink-0">{numbers[k]}{s.sub ? "" : "."}</span>
                <Input className="h-8 text-xs flex-1 font-medium" value={s.title} maxLength={200} aria-label={`Heading of point ${k + 1}`} onChange={(e) => editSection(s.id, { title: e.target.value })} />
                {s.fromRecording && <Badge variant="outline" className="text-[10px] shrink-0">Drafted from recording – please check</Badge>}
                <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === 0}
                  aria-label={s.sub ? `Make point ${numbers[k]} a main point` : `Make point ${numbers[k]} a sub-point of the point above`}
                  title={s.sub ? "Make this a main point" : "Make this a sub-point of the point above"}
                  onClick={() => edit({ sections: toggleSectionSub(content.sections, s.id) })}>
                  {s.sub ? <CornerUpLeft className="w-3.5 h-3.5" /> : <CornerDownRight className="w-3.5 h-3.5" />}
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-1" aria-label={`Remove point ${k + 1} from the minutes`}
                  onClick={() => (!s.text.trim() || window.confirm("Remove this point and its wording from the minutes?")) && edit({ sections: content.sections.filter((x) => x.id !== s.id) })}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
              <Textarea rows={3} className="text-xs" value={s.text} aria-label={`Minutes for point ${k + 1}`} placeholder="What was reported, what was decided, who will do what"
                onChange={(e) => editSection(s.id, { text: e.target.value })} />
              <div className="flex flex-wrap items-center gap-1.5">
                {ctx.can_manage && <PointVoiceNote clubId={clubId} minutesId={row.id} itemId={s.id} label={numbers[k]} disabled={busy}
                beforeSave={async () => { if (dirty) await persist(); }} onQueued={voiceQueued} />}
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs shrink-0" aria-label={`Add a sub-point under point ${numbers[k].split(".")[0]}`}
                  onClick={() => edit({ sections: addSubPoint(content.sections, s.id, crypto.randomUUID()) })}><Plus className="w-3.5 h-3.5 mr-1" />Add sub-point</Button>
              </div>
            </>)}</SortablePoint>
          ))}
          </SortableContext>
          </DndContext>
          <p className="text-[11px] text-muted-foreground">The minutes can hold more points than the agenda: "Add sub-point" adds, for example, 4.1, 4.2 under point 4. Drag a point by its handle to move it; a main point takes its sub-points along. Changing the agenda afterwards does not change these minutes.</p>
          {ctx.can_manage && <p className="text-[11px] text-muted-foreground">Chairman or Secretary: use "Voice record the decision on this point" to say what was decided. SquashHub writes it up briefly under that point, below any wording already there; your own typed wording is never replaced.</p>}
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => edit({ sections: [...content.sections, { id: crypto.randomUUID(), title: "", text: "" }] })}><Plus className="w-3.5 h-3.5 mr-1" />Add point</Button>
          <label className="text-xs space-y-1 block"><span className="text-muted-foreground">Closing</span>
            <Textarea rows={2} value={content.closing} onChange={(e) => edit({ closing: e.target.value })} placeholder="e.g. The meeting closed at 19:30." /></label>

          {ctx.can_manage && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs"><Checkbox checked={membersVisible} onCheckedChange={(v) => { setMembersVisible(v === true); setDirty(true); }} />Members can see the signed minutes in Documents</label>
            {kind === "agm" && <label className="flex items-center gap-2 text-xs">Approved at the meeting of
              <Input type="date" className="h-8 w-40 text-xs" value={approvedOn} onChange={(e) => { setApprovedOn(e.target.value); setDirty(true); }} /></label>}
          </div>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => run(async () => { await persist(); await refresh(); }, "Minutes saved")} disabled={busy || !dirty}>Save draft</Button>
            {!ctx.can_manage ? null : awaiting
              ? <Button size="sm" variant="outline" onClick={() => setStatus("draft")} disabled={busy}>Back to draft</Button>
              : <Button size="sm" variant="outline" onClick={() => setStatus("awaiting_signature")} disabled={busy}><FileSignature className="w-3.5 h-3.5 mr-1" />Send for signature</Button>}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => { if (dirty) { await persist(); await refresh(); } setEditing(false); })}>{dirty ? "Save and close editing" : "Done editing"}</Button>
            {dirty && <span className="text-[11px] text-muted-foreground self-center">Unsaved changes</span>}
          </div>

          {ctx.can_manage && <RecordingsCard clubId={clubId} minutesId={row.id} sections={content.sections} onApply={applyRecording} autoApply={voiceNotes} />}

          {kind === "agm" && ctx.can_manage && (
            <div className="rounded border border-border p-2 space-y-2">
              <p className="text-xs font-semibold">Share the draft with members</p>
              <p className="text-[11px] text-muted-foreground">AGM minutes are only approved at the next AGM. Until then they can go to members as a draft, clearly marked "{DRAFT_AGM_LABEL}". Nothing is sent automatically.</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={publishDraft} disabled={busy}>{row.draft_circulated_at ? "Update the draft in Documents" : "Put the draft in Documents"}</Button>
                {row.draft_circulated_at && <span className="text-[11px] text-muted-foreground">In Documents since {longDate(row.draft_circulated_at)}</span>}
              </div>
              {row.draft_circulated_at && <DraftMinutesEmail clubId={clubId} clubName={clubName} minutesId={row.id} heading={content.heading} />}
            </div>
          )}
        </div>
      )}

      {ctx.can_sign ? (
        <div className="rounded border border-primary/40 p-2 space-y-2">
          <p className="text-xs font-semibold flex items-center gap-1.5"><FileSignature className="w-3.5 h-3.5 text-primary" />Chairman's signature</p>
          {!signing
            ? <Button size="sm" onClick={() => setSigning(true)} disabled={busy}>Sign the minutes</Button>
            : <>
                <p className="text-[11px] text-muted-foreground">Read the minutes above first. Your signature makes them the final approved minutes: they are locked and filed in the club's Documents.</p>
                <SignaturePad onChange={setSig} allowSave={false} />
                <div className="flex gap-2">
                  <Button size="sm" onClick={sign} disabled={busy || !sig}>Sign — final approved minutes</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSigning(false)} disabled={busy}>Not now</Button>
                </div>
              </>}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">{awaiting ? "Waiting for the Chairman to sign." : ""} Only the Chairman can sign{ctx.has_chairman ? "" : " (a club admin signs while no Chairman is appointed)"}; until then the minutes stay a draft.</p>
      )}
    </Card>
  );
}

/** One point of the minutes that can be dragged by its handle; the wording inside stays editable. */
function SortablePoint({ id, sub, number, children }: { id: string; sub: boolean; number: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button type="button" className="h-7 w-5 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground hover:bg-accent cursor-grab active:cursor-grabbing touch-none"
      aria-label={`Drag point ${number} to another position`} {...attributes} {...listeners}><GripVertical className="w-3.5 h-3.5" /></button>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded border border-border bg-card p-2 space-y-1 ${sub ? "ml-6" : ""} ${isDragging ? "relative z-10 opacity-80 shadow-lg" : ""}`}>
      {children(handle)}
    </div>
  );
}
