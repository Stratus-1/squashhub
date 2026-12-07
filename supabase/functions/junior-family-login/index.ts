// junior-family-login
// Lets a parent who holds a junior family's private link create their SquashHub login without a
// separate confirmation email, but ONLY for the address that link was emailed to
// (`junior_family_invites.email_sent_to`): holding the link is the proof that the address is theirs.
// Any other address gets `needs_confirmation` and the app falls back to the normal confirmed sign-up.
// `parent_email` is never trusted here, because the link holder can change it on the form.
//
// Public body:  { token, email, password, name?, phone? }
//   -> { mode: "created" | "activated" | "exists" | "needs_confirmation" }
// Platform administrator body (signed in): { activate_invite_ids: uuid[] }
//   -> { results: [{ invite, status }] }  activates logins already created with the invited address.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Public = z.object({
  token: z.string().regex(/^[0-9a-f]{48}$/),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(72),
  name: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
});
const Admin = z.object({ activate_invite_ids: z.array(z.string().uuid()).min(1).max(30) });

const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

type Db = ReturnType<typeof createClient>;

/** The login that uses this address, if any (profiles mirror every login's email). */
async function loginFor(admin: Db, email: string) {
  const pattern = email.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: rows } = await admin.from("profiles").select("id").ilike("email", pattern).limit(2);
  for (const r of (rows ?? []) as { id: string }[]) {
    const { data } = await admin.auth.admin.getUserById(r.id);
    if (data?.user && (data.user.email ?? "").toLowerCase() === email) return data.user;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  try {
    const asAdmin = Admin.safeParse(body);
    if (asAdmin.success) {
      const auth = req.headers.get("Authorization") || "";
      const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const { data: u } = await asUser.auth.getUser();
      if (!u?.user) return json({ error: "Please log in again." }, 401);
      const { data: ok } = await admin.rpc("is_platform_admin", { _user_id: u.user.id });
      if (ok !== true) return json({ error: "Only the platform administrator can do this." }, 403);
      const results: { invite: string; status: string }[] = [];
      for (const id of asAdmin.data.activate_invite_ids) {
        const { data: inv } = await admin.from("junior_family_invites").select("id, email_sent_to, revoked_at").eq("id", id).maybeSingle();
        const to = String((inv as any)?.email_sent_to ?? "").toLowerCase();
        if (!inv || (inv as any).revoked_at || !to) { results.push({ invite: id, status: "skipped: no emailed address" }); continue; }
        const user = await loginFor(admin, to);
        if (!user) { results.push({ invite: id, status: "skipped: no login yet" }); continue; }
        if (user.email_confirmed_at) { results.push({ invite: id, status: "already active" }); continue; }
        const { error } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
        results.push({ invite: id, status: error ? "failed" : "activated" });
      }
      return json({ results });
    }

    const parsed = Public.safeParse(body);
    if (!parsed.success) return json({ error: "Please check the email address and use a password of at least 8 characters.", fields: parsed.error.flatten().fieldErrors }, 400);
    const b = parsed.data;
    const { data: inv } = await admin.from("junior_family_invites")
      .select("id, email_sent_to, revoked_at, expires_at").eq("token_hash", await sha256(b.token)).maybeSingle();
    const i = inv as { id: string; email_sent_to: string | null; revoked_at: string | null; expires_at: string } | null;
    if (!i || i.revoked_at) return json({ error: "This link is not valid." }, 404);
    if (new Date(i.expires_at).getTime() < Date.now()) return json({ error: "This link has expired. Please ask the junior association to send a new one." }, 410);
    if (!i.email_sent_to || i.email_sent_to.toLowerCase() !== b.email) return json({ mode: "needs_confirmation" });

    const existing = await loginFor(admin, b.email);
    if (existing?.email_confirmed_at) return json({ mode: "exists" });
    if (existing) {
      // Created earlier but never confirmed: the link holder owns the address, so their password applies.
      const { error } = await admin.auth.admin.updateUserById(existing.id, { email_confirm: true, password: b.password });
      if (error) return json({ error: "The login could not be activated. Please try again." }, 400);
      return json({ mode: "activated" });
    }
    const now = new Date().toISOString();
    const { error } = await admin.auth.admin.createUser({
      email: b.email, password: b.password, email_confirm: true,
      user_metadata: { name: b.name || "", ...(b.phone ? { phone: b.phone } : {}), terms_accepted_at: now, privacy_accepted_at: now },
    });
    if (error) {
      if (/registered|exists/i.test(error.message)) return json({ mode: "exists" });
      return json({ error: /password/i.test(error.message) ? error.message : "The login could not be created. Please try again." }, 400);
    }
    return json({ mode: "created" });
  } catch (e) {
    console.error("junior-family-login failed", (e as Error)?.name ?? "error");
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
