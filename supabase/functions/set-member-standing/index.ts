// Club admin suspends / resigns / reinstates a member. The DB RPC does the
// authorisation + state change + audit log; on suspension we email the member
// a formal notice citing the club rule and reason.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { z } from 'npm:zod@3.23.8'
import { sendAppEmail } from '../_shared/send-app-email.ts'
import { resolveSuspensionNotice, SUSPENSION_NOTICE_MAX } from '../_shared/member-suspension-notice.ts'

const Body = z.object({
  member_id: z.string().uuid(),
  status: z.enum(['active', 'suspended', 'resigned']),
  rule: z.string().max(200).optional().nullable(),
  reason: z.string().max(2000).optional().nullable(),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  send_email: z.boolean().optional().default(true),
  // Wording edited for this send; empty = the club's saved default.
  message: z.string().max(SUSPENSION_NOTICE_MAX).optional().nullable(),
})

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const auth = req.headers.get('Authorization') || ''
    if (!auth.startsWith('Bearer ')) return json({ error: 'Not authenticated' }, 401)
    const url = Deno.env.get('SUPABASE_URL')!
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false },
    })
    const { data: u } = await userClient.auth.getUser()
    if (!u?.user) return json({ error: 'Not authenticated' }, 401)

    const parsed = Body.safeParse(await req.json())
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400)
    const { member_id, status, rule, reason, until, send_email, message } = parsed.data

    const { error: rpcErr } = await userClient.rpc('admin_set_member_standing', {
      _member_id: member_id, _status: status, _rule: rule ?? null, _reason: reason ?? null, _until: status === 'suspended' ? (until ?? null) : null,
    })
    if (rpcErr) return json({ error: rpcErr.message }, 403)

    const untilText = until ? new Date(until + 'T12:00:00Z').toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' }) : undefined
    let email: string = 'skipped'
    if (status === 'suspended' && send_email) {
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
      const { data: m } = await admin.from('club_members')
        .select('id, name, email, club_id, suspended_at').eq('id', member_id).maybeSingle()
      const { data: club } = m ? await admin.from('clubs').select('name, email, suspension_rules').eq('id', m.club_id).maybeSingle() : { data: null }
      const body = resolveSuspensionNotice(message, (club as any)?.suspension_rules?.manual_notice_message)
      if (!m?.email) {
        email = 'no_email'
      } else {
        const res = await sendAppEmail({
          templateName: 'member-suspension',
          recipientEmail: m.email,
          clubId: m.club_id,
          idempotencyKey: `member-suspension-${member_id}-${m.suspended_at ?? Date.now()}`,
          templateData: {
            memberName: m.name || 'Member',
            clubName: (club as any)?.name || 'Your club',
            rule: rule || undefined,
            reason: reason || undefined,
            untilDate: untilText,
            effectiveDate: new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' }),
            contactEmail: (club as any)?.email || undefined,
            body,
          },
        })
        email = res.ok ? (res.sent ? 'sent' : 'suppressed') : 'failed'
        // Copy the club's own email address so the committee has the letter on file.
        const clubEmail = (club as any)?.email?.trim()
        if (clubEmail && clubEmail.toLowerCase() !== m.email.toLowerCase()) {
          await sendAppEmail({
            templateName: 'member-suspension',
            recipientEmail: clubEmail,
            clubId: m.club_id,
            idempotencyKey: `member-suspension-club-${member_id}-${m.suspended_at ?? Date.now()}`,
            templateData: {
              memberName: m.name || 'Member',
              clubName: (club as any)?.name || 'Your club',
              rule: rule || undefined,
              reason: reason || undefined,
              untilDate: untilText,
              effectiveDate: new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' }),
              contactEmail: clubEmail,
              body,
            },
          }).catch((e) => console.error('club copy failed', (e as Error).message))
        }
      }
    }
    return json({ ok: true, email })
  } catch (e) {
    console.error('set-member-standing failed', (e as Error).message)
    return json({ error: 'Something went wrong' }, 500)
  }
})
