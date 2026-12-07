import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { Loader2, Mic, Sparkles, Square, Trash2, Upload } from "lucide-react";
import { MAX_RECORDING_MB, RECORDING_ACCEPT, RECORDING_PART_MINUTES, recordingProblem } from "@/lib/meetings/recordings";
import { minutesNumbers, type RecordingDraftLine } from "@/lib/meetings/minutes";

const db = supabase as any;
const BUCKET = "club-meetings";
const WHOLE = "whole";
const LABEL: Record<string, string> = { uploaded: "Uploaded", processing: "Being written up…", drafted: "Draft ready", applied: "Added to minutes", failed: "Could not be written up" };

/**
 * Recordings of a meeting (whole meeting or one agenda point). A recording is only written up
 * when the secretary asks, and its brief notes go into the draft only when the secretary adds them.
 */
export function RecordingsCard({ clubId, minutesId, sections, onApply, readOnly, autoApply }: {
  clubId: string; minutesId: string; sections: { id: string; title: string; sub?: boolean }[];
  onApply?: (lines: RecordingDraftLine[], forPoint: boolean) => Promise<{ filled: number; skipped: number }>; readOnly?: boolean;
  /** Voice notes recorded on a point this session: their wording is added as soon as it is ready. */
  autoApply?: string[];
}) {
  const qc = useQueryClient();
  const key = ["meeting-recordings", minutesId];
  const [point, setPoint] = useState(WHOLE);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const partTimer = useRef<number | null>(null);
  const part = useRef(0);
  const stopping = useRef(false);

  const { data: rows = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.rpc("meeting_recordings_list", { p_minutes: minutesId });
      if (error) throw error;
      return (data ?? []) as any[];
    },
    refetchInterval: (q) => ((q.state.data as any[] | undefined)?.some((r) => r.status === "processing") ? 5000 : false),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const fail = (title: string, e: any) => toast({ title, description: e?.message, variant: "destructive" });

  const store = async (blob: Blob, name: string) => {
    const problem = recordingProblem({ size: blob.size, type: blob.type, name });
    if (problem) throw new Error(problem);
    const path = `${clubId}/recordings/${minutesId}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || undefined });
    if (error) throw error;
    const { error: re } = await db.rpc("meeting_recording_add", {
      p_minutes: minutesId, p_item: point === WHOLE ? null : point, p_path: path, p_name: name, p_mime: blob.type || null, p_size: blob.size,
    });
    if (re) { await supabase.storage.from(BUCKET).remove([path]); throw re; }
  };

  const upload = async (files: FileList | null) => {
    setBusy(true);
    try { for (const f of Array.from(files ?? [])) await store(f, f.name); await refresh(); if (files?.length) toast({ title: "Recording uploaded" }); }
    catch (e: any) { fail("Could not upload the recording", e); }
    finally { setBusy(false); }
  };

  // Each part is a complete recording of its own, so a long meeting stays under the size limit.
  const startPart = () => {
    if (!stream.current) return;
    const chunks: BlobPart[] = [];
    const rec = new MediaRecorder(stream.current, { audioBitsPerSecond: 32000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      const type = rec.mimeType || "audio/webm";
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      part.current += 1;
      try { await store(new Blob(chunks, { type }), `Recording part ${part.current}.${ext}`); await refresh(); }
      catch (e: any) { fail("Could not save the recording", e); }
      if (stopping.current) {
        stream.current?.getTracks().forEach((t) => t.stop());
        stream.current = null; setRecording(false);
        toast({ title: "Recording saved" });
      } else startPart();
    };
    recorder.current = rec;
    rec.start();
    partTimer.current = window.setTimeout(() => rec.state === "recording" && rec.stop(), RECORDING_PART_MINUTES * 60 * 1000);
  };

  const start = async () => {
    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) throw new Error("This device cannot record here. Record with the phone's own recorder and upload the file.");
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      stopping.current = false; part.current = rows.length;
      setRecording(true);
      startPart();
    } catch (e: any) { fail("Could not start recording", e?.name === "NotAllowedError" ? { message: "Allow the microphone for SquashHub, then try again." } : e); }
  };
  const stop = () => {
    stopping.current = true;
    if (partTimer.current) window.clearTimeout(partTimer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  };
  useEffect(() => () => {
    if (partTimer.current) window.clearTimeout(partTimer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const writeUp = async (r: any) => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("meeting-minutes-draft", { body: { recording_id: r.id } });
      if (error) {
        let detail = error.message;
        try { detail = (await (error as any).context?.json())?.error || detail; } catch { /* keep message */ }
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      toast({ title: "Writing brief minutes from the recording", description: "This can take a few minutes. You can keep working or come back later." });
      await refresh();
    } catch (e: any) { fail("Could not start", e); }
    finally { setBusy(false); }
  };

  const apply = async (r: any) => {
    if (!onApply) return;
    setBusy(true);
    try {
      const { filled, skipped } = await onApply((r.draft?.lines ?? []) as RecordingDraftLine[], !!r.agenda_item_id);
      const { error } = await db.rpc("meeting_recording_mark_applied", { p_id: r.id });
      if (error) throw error;
      await refresh();
      toast({ title: filled ? `Added to ${filled} agenda point${filled === 1 ? "" : "s"} — please check the wording` : "Nothing was added",
        description: skipped ? `${skipped} point${skipped === 1 ? "" : "s"} left as they were because they already hold your own wording.` : undefined });
    } catch (e: any) { fail("Could not add the notes", e); }
    finally { setBusy(false); }
  };

  const remove = async (r: any) => {
    if (!window.confirm(`Delete "${r.file_name}"? The recording cannot be recovered.`)) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("meeting_recording_delete", { p_id: r.id });
      if (error) throw error;
      if (data) await supabase.storage.from(BUCKET).remove([data as string]);
      await refresh();
    } catch (e: any) { fail("Could not delete the recording", e); }
    finally { setBusy(false); }
  };

  // A voice note is recorded for one point on purpose, so its wording goes in without a second tap.
  const applyRef = useRef(apply); applyRef.current = apply;
  const autoDone = useRef(new Set<string>());
  useEffect(() => {
    const next = rows.find((r) => r.status === "drafted" && autoApply?.includes(r.id) && !autoDone.current.has(r.id));
    if (!next || busy) return;
    autoDone.current.add(next.id);
    void applyRef.current(next);
  }, [rows, autoApply, busy]);

  const numbers = minutesNumbers(sections);
  const pointName = (id: string | null) => (id ? sections.find((s) => s.id === id)?.title ?? "Agenda point" : "Whole meeting");
  if (readOnly && !rows.length) return null;

  return (
    <div className="rounded border border-border p-2 space-y-2">
      <p className="text-xs font-semibold flex items-center gap-1.5"><Mic className="w-3.5 h-3.5 text-primary" />Meeting recordings</p>
      {readOnly
        ? <p className="text-[11px] text-muted-foreground">The minutes are signed. The recordings are no longer needed and can be deleted.</p>
        : <>
            <p className="text-[11px] text-muted-foreground">Record here or upload a recording of the whole meeting or of one agenda point. SquashHub can then write very brief minutes from it for you to check. Recordings stay private to the people who manage meetings. Up to {MAX_RECORDING_MB} MB per recording; recording here starts a new part every {RECORDING_PART_MINUTES} minutes.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={point} onValueChange={setPoint} disabled={recording}>
                <SelectTrigger className="h-8 text-xs w-56" aria-label="What the recording covers"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={WHOLE}>Whole meeting</SelectItem>
                  {sections.map((s, k) => <SelectItem key={s.id} value={s.id}>{numbers[k]}{s.sub ? "" : "."} {s.title || "Agenda point"}</SelectItem>)}
                </SelectContent>
              </Select>
              {recording
                ? <Button size="sm" variant="destructive" className="h-8" onClick={stop}><Square className="w-3.5 h-3.5 mr-1" />Stop recording</Button>
                : <Button size="sm" variant="outline" className="h-8" onClick={start} disabled={busy}><Mic className="w-3.5 h-3.5 mr-1" />Record</Button>}
              <label className={`h-8 px-3 inline-flex items-center rounded-md border border-input text-xs font-medium ${busy || recording ? "opacity-50 pointer-events-none" : "cursor-pointer hover:bg-accent"}`}>
                <Upload className="w-3.5 h-3.5 mr-1" />Upload recording
                <input type="file" multiple accept={RECORDING_ACCEPT} className="hidden" disabled={busy || recording} onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
              </label>
              {recording && <span className="text-xs text-destructive flex items-center gap-1" aria-live="polite"><span className="w-2 h-2 rounded-full bg-destructive animate-pulse" />Recording…</span>}
            </div>
          </>}
      {rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 text-xs border-t border-border pt-2">
          <span className="flex-1 min-w-[10rem] truncate">{r.file_name} <span className="text-muted-foreground">· {pointName(r.agenda_item_id)}</span></span>
          <Badge variant="secondary" className="text-[10px]">{r.status === "processing" && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}{LABEL[r.status] ?? r.status}</Badge>
          {!readOnly && (r.status === "uploaded" || r.status === "failed") && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => writeUp(r)}><Sparkles className="w-3.5 h-3.5 mr-1" />Write brief minutes</Button>}
          {!readOnly && r.status === "drafted" && <Button size="sm" className="h-7 text-xs" disabled={busy} onClick={() => apply(r)}>Add to minutes</Button>}
          {r.status !== "processing" && <Button size="sm" variant="ghost" className="h-7 px-1" disabled={busy} aria-label={`Delete ${r.file_name}`} onClick={() => remove(r)}><Trash2 className="w-3.5 h-3.5" /></Button>}
          {r.status === "failed" && r.error && <p className="w-full text-[11px] text-destructive">{r.error}</p>}
        </div>
      ))}
    </div>
  );
}
