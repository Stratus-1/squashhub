import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { Loader2, Mic, Square } from "lucide-react";
import { VOICE_NOTE_MAX_MINUTES, recordingProblem } from "@/lib/meetings/recordings";

const db = supabase as any;

/**
 * Quick voice note for one agenda point: tap, say what was decided, tap again. The note is saved as
 * a private recording of that point and written up briefly straight away; `onQueued` receives the
 * recording so its wording can be added to the point when it is ready.
 */
export function PointVoiceNote({ clubId, minutesId, itemId, label, disabled, beforeSave, onQueued }: {
  clubId: string; minutesId: string; itemId: string; label: string; disabled?: boolean;
  /** Saves unsaved wording first, so the write-up sees this point as it is on screen. */
  beforeSave: () => Promise<void>; onQueued: (recordingId: string) => void;
}) {
  const [state, setState] = useState<"idle" | "recording" | "saving">("idle");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const release = () => {
    if (timer.current) window.clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => release, []);

  const save = async (blob: Blob) => {
    const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    const name = `Voice note - point ${label}.${ext}`;
    const problem = recordingProblem({ size: blob.size, type: blob.type, name });
    if (problem) throw new Error(problem);
    await beforeSave();
    const path = `${clubId}/recordings/${minutesId}/${crypto.randomUUID()}-voice-note.${ext}`;
    const up = await supabase.storage.from("club-meetings").upload(path, blob, { contentType: blob.type || undefined });
    if (up.error) throw up.error;
    const { data: id, error } = await db.rpc("meeting_recording_add", { p_minutes: minutesId, p_item: itemId, p_path: path, p_name: name, p_mime: blob.type || null, p_size: blob.size });
    if (error) { await supabase.storage.from("club-meetings").remove([path]); throw error; }
    const res = await supabase.functions.invoke("meeting-minutes-draft", { body: { recording_id: id } });
    if (res.error || res.data?.error) {
      let detail = res.data?.error || res.error?.message;
      try { detail = (await (res.error as any)?.context?.json())?.error || detail; } catch { /* keep message */ }
      onQueued("");
      throw new Error(`The voice note is saved under Meeting recordings, but could not be written up yet: ${detail}`);
    }
    onQueued(id as string);
    toast({ title: `Voice note saved for point ${label}`, description: "Its brief wording is added to this point in a moment — please check it." });
  };

  const start = async () => {
    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) throw new Error("This device cannot record here. Type the decision instead.");
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream.current, { audioBitsPerSecond: 32000 });
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        release();
        setState("saving");
        try { await save(new Blob(chunks, { type: rec.mimeType || "audio/webm" })); }
        catch (e: any) { toast({ title: "Voice note", description: e?.message, variant: "destructive" }); }
        finally { setState("idle"); }
      };
      recorder.current = rec;
      rec.start();
      setState("recording");
      timer.current = window.setTimeout(() => rec.state === "recording" && rec.stop(), VOICE_NOTE_MAX_MINUTES * 60 * 1000);
    } catch (e: any) {
      release();
      toast({ title: "Could not start recording", description: e?.name === "NotAllowedError" ? "Allow the microphone for SquashHub, then try again." : e?.message, variant: "destructive" });
    }
  };
  const stop = () => { if (recorder.current?.state === "recording") recorder.current.stop(); };

  if (state === "recording") return (
    <Button size="sm" variant="destructive" className="h-7 px-2 text-xs shrink-0" onClick={stop} aria-label={`Stop the voice note for point ${label}`}>
      <Square className="w-3 h-3 mr-1" />Stop recording
    </Button>
  );
  return (
    <Button size="sm" variant="outline" className="h-7 px-2 text-xs shrink-0" disabled={disabled || state === "saving"} onClick={start}
      aria-label={`Voice record the decision on point ${label}`} title={`For the Chairman or Secretary: say what was decided on this point (up to ${VOICE_NOTE_MAX_MINUTES} minutes). It is written up briefly under this point for you to check.`}>
      {state === "saving" ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Mic className="w-3.5 h-3.5 mr-1" />}{state === "saving" ? "Writing it up…" : "Voice record the decision on this point"}
    </Button>
  );
}
