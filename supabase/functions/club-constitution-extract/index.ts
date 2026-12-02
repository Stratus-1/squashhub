// Reads a club's constitution (a document in the standard "Constitution &
// amendments" category) with Lovable AI and lists the clauses an admin looks
// up most: financial year end, suspension of members, committee meetings, AGM
// and member voting. Owner-requested 2 Dec 2026.
//
// Who may call: a document manager of the document's club (can_manage_club_documents).
// Nothing in the club's settings changes: the financial year end is only reported
// ("your constitution says …"). Clauses an admin corrected (edited: true) are kept
// when the document is read again.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";
import JSZip from "npm:jszip@3";
import { Buffer } from "node:buffer";

const MAX_AI_BYTES = 15 * 1024 * 1024;
const MAX_TEXT = 120_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOPICS = ["financial_year_end", "suspension", "committee_meetings", "agm", "voting"] as const;

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const INSTRUCTIONS = `You read a squash club's constitution and list, for the club's committee, the clauses on five topics:
- financial_year_end: when the club's financial year ends.
- suspension: suspension, expulsion, termination or discipline of members, including non-payment of fees.
- committee_meetings: committee/executive meetings — how often, notice, quorum, decisions.
- agm: annual and special general meetings — when held, notice period, quorum, business.
- voting: who may vote, proxies, majorities needed, election of office bearers.
Rules:
- Quote each clause's wording as written (any language), lightly trimmed; at most 600 characters per clause. Never invent or paraphrase a rule that is not in the document.
- clause_ref is the clause number exactly as printed (e.g. "7.3" or "12(b)"); use "" when the clause has no number.
- One entry per clause or sub-clause; a clause may appear under more than one topic when it truly covers both.
- financial_year_end_month is 1-12 for the month the financial year ends, or null when the document does not say.
- readable is false when the document cannot be read (blank, illegible scan) or is not a constitution; then return no clauses.
- Leave out personal names, ID numbers, bank details and contact details.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "financial_year_end_month", "clauses"],
  properties: {
    readable: { type: "boolean" },
    financial_year_end_month: { type: ["integer", "null"] },
    clauses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["topic", "clause_ref", "text"],
        properties: {
          topic: { type: "string", enum: [...TOPICS] },
          clause_ref: { type: "string" },
          text: { type: "string" },
        },
      },
    },
  },
};

async function docxText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return "";
  return xml.replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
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
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const body = await req.json().catch(() => ({}));
  const documentId = String(body?.document_id || "");
  const force = body?.force === true;
  if (!UUID.test(documentId)) return json({ error: "document_id required" }, 400);

  const { data: doc } = await admin.from("club_documents")
    .select("id, club_id, category_id, title, file_path, file_name, mime_type, size_bytes")
    .eq("id", documentId).maybeSingle();
  if (!doc) return json({ error: "Document not found" }, 404);
  const { data: ok } = await admin.rpc("can_manage_club_documents", { _user_id: userRes.user.id, _club_id: doc.club_id });
  if (ok !== true) return json({ error: "Not allowed" }, 403);
  const { data: cat } = await admin.from("club_document_categories").select("standard_key").eq("id", doc.category_id).maybeSingle();
  if (cat?.standard_key !== "constitution") return json({ error: "Only documents under Constitution & amendments can be summarised." }, 400);

  const { data: existing } = await admin.from("club_constitution_summaries")
    .select("id, status, clauses").eq("document_id", doc.id).maybeSingle();
  if (existing?.status === "ready" && !force) return json({ skipped: "ready" });
  const kept = (Array.isArray(existing?.clauses) ? existing!.clauses : []).filter((c: any) => c?.edited === true);

  const save = async (patch: Record<string, unknown>) => {
    const { error } = await admin.from("club_constitution_summaries").upsert(
      { club_id: doc.club_id, document_id: doc.id, updated_at: new Date().toISOString(), ...patch },
      { onConflict: "document_id" },
    );
    if (error) console.error("summary save failed", error.message);
  };
  const fail = async (message: string, status: number, code?: string) => {
    await save({ status: "failed", error: message, clauses: kept });
    return json({ error: message, code }, status);
  };

  if ((doc.size_bytes ?? 0) > MAX_AI_BYTES) return fail("This file is too large to read. Please add the clauses by hand.", 422, "too_large");
  const { data: blob, error: dlErr } = await admin.storage.from("club-documents").download(doc.file_path);
  if (dlErr || !blob) return fail("Could not open the file.", 500);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0) return fail("The file is empty.", 422);

  const mime = (doc.mime_type || "").toLowerCase();
  const kind = (String(doc.file_name || doc.file_path).split(".").pop() || "").toLowerCase();
  const intro = `Title: ${doc.title}\nFile name: ${doc.file_name}`;
  type Part =
    | { type: "input_text"; text: string }
    | { type: "input_file"; filename: string; file_data: string }
    | { type: "input_image"; image_url: string; detail: "high" };
  const content: Part[] = [];
  if (mime === "application/pdf" || kind === "pdf") {
    content.push({ type: "input_text", text: `${intro}\nThe constitution is attached.` });
    content.push({ type: "input_file", filename: doc.file_name || "constitution.pdf", file_data: `data:application/pdf;base64,${Buffer.from(bytes).toString("base64")}` });
  } else if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mime)) {
    content.push({ type: "input_text", text: `${intro}\nThe constitution is attached as a photo or scan.` });
    content.push({ type: "input_image", image_url: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`, detail: "high" });
  } else {
    let text = "";
    try {
      if (kind === "docx") text = await docxText(bytes);
      else if (mime.startsWith("text/") || ["txt", "md"].includes(kind)) text = new TextDecoder().decode(bytes);
    } catch (e) { console.error("text extraction failed", (e as Error)?.message); }
    if (!text.trim()) return fail("This type of file can't be read. Upload the constitution as a PDF, or add the clauses by hand.", 422, "unsupported");
    content.push({ type: "input_text", text: `${intro}\nConstitution text:\n${text.slice(0, MAX_TEXT)}` });
  }

  await save({ status: "pending", error: null, clauses: kept });

  let raw = "";
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: INSTRUCTIONS,
      input: [{ role: "user", content }],
      reasoning: { effort: "low" },
      store: false,
      text: { format: { type: "json_schema", name: "constitution_summary", schema: SCHEMA, strict: true } },
    });
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") raw += ev.delta;
    }
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("constitution extract failed", e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
      if (e.httpStatus === 402) return fail("Lovable AI credits have run out. Add credits in Settings → Plans & credits, then try again.", 402, "credits");
      if (e.httpStatus === 429) return fail("AI is busy right now. Please try again in a minute.", 429, "rate_limited");
      if (e.httpStatus === 403) return fail("AI is not available for this workspace right now.", 403, "denied");
      return fail("The constitution could not be read. You can add the clauses by hand.", 502);
    }
    console.error("constitution extract failed", (e as Error)?.message);
    return fail("The constitution could not be read. You can add the clauses by hand.", 500);
  }

  let out: { readable: boolean; financial_year_end_month: number | null; clauses: Array<{ topic: string; clause_ref: string; text: string }> } | null = null;
  try { out = JSON.parse(raw); } catch { out = null; }
  if (!out) return fail("The constitution could not be read. You can add the clauses by hand.", 502);
  if (!out.readable) return fail("This document could not be read as a constitution (a scan or photo may be unclear). You can add the clauses by hand.", 422, "unreadable");

  const fresh = (out.clauses || [])
    .filter((c) => (TOPICS as readonly string[]).includes(c.topic) && String(c.text || "").trim())
    .slice(0, 80)
    .map((c) => ({
      id: crypto.randomUUID(),
      topic: c.topic,
      ref: String(c.clause_ref || "").trim().slice(0, 40),
      text: String(c.text).replace(/\s+/g, " ").trim().slice(0, 800),
    }));
  const month = Number.isInteger(out.financial_year_end_month) && out.financial_year_end_month! >= 1 && out.financial_year_end_month! <= 12
    ? out.financial_year_end_month : null;
  const clauses = [...kept, ...fresh];
  await save({
    status: "ready", error: null, clauses, financial_year_end_month: month,
    extracted_at: new Date().toISOString(), confirmed_at: null, confirmed_by: null,
  });
  return json({ status: "ready", clauses: clauses.length, financial_year_end_month: month });
});
