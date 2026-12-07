// Writes very brief draft minutes from a meeting recording (Committee Assistance).
//
// Who may call: someone who manages the club's meetings (can_manage_club_meetings:
// Secretary, Chairman, club admin). It runs only on an explicit button press, once per
// recording (status guard), and never retries on its own.
// What it changes: only the recording row (status, transcript, draft). The minutes are
// NOT touched here — the secretary adds the notes to the draft in the app, where typed
// wording always wins. The transcript stays server-side; nothing spoken is logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { GatewayError, streamResponse, transcribeAudio } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";

const BUCKET = "club-meetings";
const MAX_BYTES = 26 * 1024 * 1024;
const MAX_TRANSCRIPT = 150_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const INSTRUCTIONS = `You write the minutes of a squash club's committee meeting or AGM from a transcript of its recording.
Rules:
- Very brief: at most four short sentences per agenda point. Record only what was reported, what was decided and who will do what. No word-for-word account, no small talk.
- Past tense, third person, plain wording. Write in the language the meeting was mainly held in.
- Use only the agenda point ids you are given. Leave a point out when the transcript says nothing about it.
- Never invent a decision, name, date or amount. Give names and amounts exactly as said; when one is unclear, add "(check)" after it.
- Do not include ID numbers, bank details, phone numbers or email addresses.`;

type Section = { id: string; title: string };

function friendly(e: unknown): string {
  if (e instanceof GatewayError) {
    if (e.httpStatus === 402) return "Lovable AI credits have run out. Add credits in Settings → Plans & credits, then try again.";
    if (e.httpStatus === 429) return "The writing service is busy. Please try again in a few minutes.";
    if (e.httpStatus === 413) return "This recording is too long to write up in one go. Record per agenda point or upload shorter parts.";
  }
  return "The recording could not be written up. Check that it plays and has clear sound, then try again.";
}

async function process(admin: ReturnType<typeof createClient>, rec: any, sections: Section[]) {
  try {
    const { data: blob, error } = await admin.storage.from(BUCKET).download(rec.path);
    if (error || !blob) throw new Error("download");
    if (blob.size > MAX_BYTES) { await fail(admin, rec.id, "This recording is too large. Record per agenda point or upload shorter parts."); return; }

    const file = new File([blob], rec.file_name || "recording.webm", { type: rec.mime_type || blob.type || "audio/webm" });
    const heard = await transcribeAudio({ model: "openai/gpt-transcribe", file });
    const transcript = (typeof heard === "string" ? heard : heard?.text ?? "").trim();
    if (transcript.length < 20) { await fail(admin, rec.id, "No speech could be heard in this recording."); return; }

    const scope = rec.agenda_item_id ? sections.filter((s) => s.id === rec.agenda_item_id) : sections;
    const points = scope.length ? scope : sections;
    const schema = {
      type: "object", additionalProperties: false, required: ["lines"],
      properties: {
        lines: {
          type: "array",
          items: {
            type: "object", additionalProperties: false, required: ["item_id", "text"],
            properties: { item_id: { type: "string", enum: points.map((p) => p.id) }, text: { type: "string" } },
          },
        },
      },
    };
    const brief = `${rec.agenda_item_id ? "The recording covers only this one agenda point; it may be a short voice note by the Chairman or Secretary stating what was decided. Always return exactly one line for this point with the decision, any action and who is responsible, even when the note is short." : "The recording covers the meeting; place each matter under the agenda point it belongs to."}\n\nAgenda points:\n${points.map((p, k) => `${k + 1}. id=${p.id} — ${p.title || "Agenda point"}`).join("\n")}\n\nTranscript:\n${transcript.slice(0, MAX_TRANSCRIPT)}`;

    let raw = "";
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: INSTRUCTIONS,
      input: [{ role: "user", content: brief }],
      reasoning: { effort: "low" },
      store: false,
      text: { format: { type: "json_schema", name: "brief_minutes", schema, strict: true } },
    });
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") raw += ev.delta;
    }
    const ids = new Set(points.map((p) => p.id));
    const parsed = JSON.parse(raw) as { lines?: { item_id?: string; text?: string }[] };
    let lines = (parsed.lines ?? [])
      .filter((l) => l?.item_id && ids.has(l.item_id) && String(l.text ?? "").trim())
      .map((l) => ({ item_id: l.item_id as string, text: String(l.text).trim().slice(0, 1500) }));
    // A voice note is recorded for one point on purpose: what was said is kept under it rather than dropped.
    if (!lines.length && rec.agenda_item_id && scope.length === 1) lines = [{ item_id: scope[0].id, text: transcript.slice(0, 1500) }];
    if (!lines.length) { await fail(admin, rec.id, "Nothing in this recording could be matched to the agenda points.", transcript); return; }

    await admin.from("club_meeting_recordings").update({ status: "drafted", error: null, transcript, draft: { lines }, processed_at: new Date().toISOString() }).eq("id", rec.id);
  } catch (e) {
    if (e instanceof GatewayError) console.error("meeting minutes draft failed", e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
    else console.error("meeting minutes draft failed", (e as Error)?.name ?? "error");
    await fail(admin, rec.id, friendly(e));
  }
}

async function fail(admin: ReturnType<typeof createClient>, id: string, message: string, transcript?: string) {
  await admin.from("club_meeting_recordings")
    .update({ status: "failed", error: message, processed_at: new Date().toISOString(), ...(transcript ? { transcript } : {}) }).eq("id", id);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Please log in again." }, 401);
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: userRes, error: userErr } = await asUser.auth.getUser();
  if (userErr || !userRes?.user) return json({ error: "Please log in again." }, 401);

  let body: { recording_id?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const recordingId = typeof body.recording_id === "string" ? body.recording_id : "";
  if (!UUID.test(recordingId)) return json({ error: "Invalid recording" }, 400);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: rec } = await admin.from("club_meeting_recordings")
    .select("id, club_id, minutes_id, agenda_item_id, path, file_name, mime_type, size_bytes, status").eq("id", recordingId).maybeSingle();
  if (!rec) return json({ error: "Recording not found" }, 404);

  // The caller's own rights decide, checked as the caller.
  const { data: allowed } = await asUser.rpc("can_manage_club_meetings", { p_club: rec.club_id });
  if (allowed !== true) return json({ error: "Only the Secretary, Chairman or a club admin can write up a recording." }, 403);

  const { data: minutes } = await admin.from("club_meeting_minutes").select("status, content").eq("id", rec.minutes_id).maybeSingle();
  if (!minutes || minutes.status === "signed") return json({ error: "These minutes are signed and can no longer be changed." }, 409);
  const sections: Section[] = (Array.isArray((minutes.content as any)?.sections) ? (minutes.content as any).sections : [])
    .filter((s: any) => s && typeof s.id === "string").map((s: any) => ({ id: s.id, title: String(s.title ?? "") }));
  if (!sections.length) return json({ error: "The minutes have no agenda points to write under." }, 409);
  if ((rec.size_bytes ?? 0) > MAX_BYTES) return json({ error: "This recording is too large. Record per agenda point or upload shorter parts." }, 413);

  // One run per recording: only an uploaded (or previously failed) recording can be claimed.
  const { data: claimed } = await admin.from("club_meeting_recordings")
    .update({ status: "processing", error: null }).eq("id", rec.id).in("status", ["uploaded", "failed"]).select("id");
  if (!claimed?.length) return json({ error: "This recording is already being written up or has been written up." }, 409);

  // Long recordings outlive the request: finish in the background, the app shows progress.
  // @ts-ignore EdgeRuntime exists in the hosted runtime
  EdgeRuntime.waitUntil(process(admin, rec, sections));
  return json({ ok: true, status: "processing" }, 202);
});
