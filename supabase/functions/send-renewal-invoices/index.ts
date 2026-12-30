import { createClient } from 'npm:@supabase/supabase-js@2'
import { invoicePayUrl, invoiceRecurringUrl } from '../_shared/invoice-pay-token.ts'
import { payNowGateway } from '../_shared/invoice-pay.ts'
import { longDate, renewalInvoiceDate } from '../_shared/invoice-date.ts'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { createInvoicePdfBuilder } from './invoice-pdf.ts'
import { sendAppEmail } from '../_shared/send-app-email.ts'
import { earlyBonusNote, recurringOffer } from './renewal-notes.ts'
import { financialCaller, assertFinanceAdministrator } from '../_shared/chairman-finance.ts'
import { authenticateCronRequest } from '../_shared/cron-auth.ts'
import { attachmentGapWaitMs, clubSmtpHasRoom, clubSmtpSentLastHour } from '../_shared/club-smtp-pace.ts'

// Match the existing five-invoice Send all groups; wall time alone does not bound PDF CPU.
const MAX_PDFS_PER_RUN = 5
const RUN_BUDGET_MS = 35_000
const MAX_CONTINUATIONS = 60

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  let onlyIds: string[] | null = null
  let testEmail: string | null = null
  // Set by the payment functions when a recurring payment has just become active.
  let confirmMandateId: string | null = null
  // How many times the unattended job has already handed its remaining invoices on.
  let continued = 0
  try {
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}))
      if (Array.isArray(body?.ids)) onlyIds = body.ids
      if (Number.isInteger(body?.continued) && body.continued > 0) continued = body.continued
      if (typeof body?.mandate_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.mandate_id)) confirmMandateId = body.mandate_id
      if (typeof body?.test_email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.test_email.trim())) testEmail = body.test_email.trim().toLowerCase()
    }
  } catch (_) {}

  if (confirmMandateId) {
    // Only the payment functions (service key) may ask for the set-up confirmation.
    let service = false
    try { service = (await financialCaller(req, supabase as any)) === null } catch (_) { service = false }
    if (!service) return new Response(JSON.stringify({ error: 'Not allowed' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    onlyIds = await confirmationInvoiceIds(supabase, confirmMandateId)
    if (!onlyIds.length) return new Response(JSON.stringify({ checked: 0, sent: 0, failed: 0, skipped: 0 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  const today = new Date().toISOString().slice(0, 10)
  // The unattended send runs every hour so invoices held back by a club's email pace go out
  // in the following hours; it only works during the day (09:00-19:59 Johannesburg).
  if (!onlyIds && !confirmMandateId) {
    const hourSA = new Date(Date.now() + 2 * 3600 * 1000).getUTCHours()
    if (hourSA < 9 || hourSA >= 20) return new Response(JSON.stringify({ checked: 0, sent: 0, failed: 0, skipped: 0, waiting: 0, outside_hours: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
  let query = supabase
    .from('club_member_fee_payments')
    .select(`
      id, fee_label, amount, invoice_number, invoice_due_date, invoice_renewal_date, invoice_issued_at, club_member_id,
      fee_type, season_year, is_pass_through, auto_seeded, invoice_email_status,
      club_members:club_member_id ( id, name, email, club_id, user_id, fee_category_id,
        clubs:club_id ( name, payment_gateway, payment_gateways, subdomain, email, phone, logo_url,
          early_payment_bonus_enabled, early_payment_bonus_percent, early_payment_bonus_pay_by, early_payment_bonus_season_year )
      )
    `)
    .eq('paid', false)
    .order('id')
    .limit(500)
  // A copy to another address (test/forward) may also be made of an already-sent, unpaid invoice.
  if (!testEmail && !confirmMandateId) query = query.eq('invoice_email_status', 'pending')

  if (onlyIds && onlyIds.length) {
    query = query.in('id', onlyIds)
  } else {
    query = query.lte('invoice_send_date', today)
  }

  const { data: rows, error } = await query

  if (error) {
    console.error('fetch failed', error)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    })
  }

  try {
    // The managed hourly schedule signs in with its own credential; everyone else as before.
    const userId = authenticateCronRequest(req) === null ? null : await financialCaller(req, supabase as any)
    if (testEmail && (!userId || onlyIds?.length !== 1)) throw new Error('Test send needs a signed-in finance administrator and one invoice')
    if (userId) {
      if (!onlyIds?.length) throw new Error('Choose invoices for financial administration')
      const clubs = new Set<string>((rows ?? []).map((r: any) => r.club_members?.club_id).filter(Boolean))
      for (const clubId of clubs) await assertFinanceAdministrator(supabase as any, userId, clubId)
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Financial permission required' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  let testLinks: Record<string, string | undefined> | undefined
  let sent = 0
  let failed = 0
  let skipped = 0
  const clubSecretsCache = new Map<string, any>()
  const recurringCache = new Map<string, any>()
  const categoryCache = new Map<string, any>()
  const todaySA = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10)

  // One invoice takes about three seconds (PDF + mail server). A request that runs too long is
  // cut off by the platform with nothing reported, so stop in good time and report what is left.
  const startedAt = Date.now()
  let remaining = 0
  // Clubs whose mailbox has used this hour's allowance: their invoices stay unsent for a later hour.
  const fullClubs = new Set<string>()
  const waitingIds: string[] = []
  const paceChecked = new Set<string>()
  // Start of the previous email that carried a PDF, to keep a steady gap between them.
  let lastAttachmentSendAt: number | null = null
  let pdfAttempts = 0
  const buildInvoicePdf = createInvoicePdfBuilder()
  for (const [index, r] of (rows ?? []).entries()) {
    if (pdfAttempts >= MAX_PDFS_PER_RUN || Date.now() - startedAt > RUN_BUDGET_MS) { remaining = (rows ?? []).length - index; break }
    const cm: any = r.club_members
    const club: any = cm?.clubs
    if ((!cm?.email && !testEmail) || !club) {
      skipped++
      continue
    }
    if (fullClubs.has(cm.club_id) && !testEmail && !confirmMandateId) { waitingIds.push(r.id); continue }

    let secrets = clubSecretsCache.get(cm.club_id)
    if (!secrets) {
      const { data: s } = await supabase
        .from('club_secrets')
        .select('bank_name, bank_account_name, bank_account_number, bank_branch_code, bank_reference, smtp_host, smtp_hourly_limit')
        .eq('club_id', cm.club_id)
        .maybeSingle()
      secrets = s || {}
      clubSecretsCache.set(cm.club_id, secrets)
    }

    // Checked once per club before any PDF is made: the send runs every few minutes, and a club
    // whose mailbox is still full this hour must cost that run nothing. The send itself rechecks.
    if (!testEmail && !confirmMandateId && secrets.smtp_host && !paceChecked.has(cm.club_id)) {
      paceChecked.add(cm.club_id)
      try {
        if (!clubSmtpHasRoom(String(secrets.smtp_host), secrets.smtp_hourly_limit, await clubSmtpSentLastHour(supabase, cm.club_id))) {
          fullClubs.add(cm.club_id); waitingIds.push(r.id); continue
        }
      } catch (e) { console.warn('club mailbox pace pre-check failed', (e as Error).message) }
    }

    // Extra lines: the club's early payment bonus and, where offered, paying monthly instead.
    let bonus: ReturnType<typeof earlyBonusNote> = null
    let recurringLabel: string | null = null
    let recurringMonthly: number | null = null
    try {
      bonus = earlyBonusNote(club, r as any, todaySA)
      if (!recurringCache.has(cm.club_id)) {
        const { data: rs } = await supabase.from('club_recurring_settings').select('recurring_enabled').eq('club_id', cm.club_id).maybeSingle()
        recurringCache.set(cm.club_id, rs ?? null)
      }
      let category: any = null
      if (cm.fee_category_id) {
        if (!categoryCache.has(cm.fee_category_id)) {
          const { data: fc } = await supabase.from('member_fee_categories').select('debit_order_eligible, annual_fee, monthly_fee').eq('id', cm.fee_category_id).eq('club_id', cm.club_id).maybeSingle()
          categoryCache.set(cm.fee_category_id, fc ?? null)
        }
        category = categoryCache.get(cm.fee_category_id)
      }
      const annualFee = (r as any).fee_type === 'club' || (r as any).fee_type === 'renewal'
      recurringLabel = annualFee ? recurringOffer(club, recurringCache.get(cm.club_id), category) : null
      // The club's own monthly fee, shown only when it differs from the invoice divided by 12.
      if (recurringLabel && (r as any).fee_type === 'renewal' && Number(category?.monthly_fee) > 0 && Number(category?.annual_fee) > 0) {
        recurringMonthly = Math.round((Number(r.amount) * Number(category.monthly_fee) / Number(category.annual_fee)) * 100) / 100
      }
    } catch (e) { console.error('invoice extra lines failed', r.id, (e as Error).message) }

    // An active recurring payment turns the email into "invoice + monthly payment is set up".
    let active: { monthly: number; day: number | null; paid: number } | null = null
    try {
      if ((r as any).fee_type === 'renewal') {
        const { data: m } = await supabase.from('stitch_mandates').select('max_amount_cents, debit_day')
          .eq('club_member_id', cm.id).eq('status', 'active').order('authorised_at', { ascending: false }).limit(1).maybeSingle()
        if (m) {
          const { data: parts } = await supabase.from('club_journal_entries').select('credit')
            .eq('fee_payment_id', r.id).eq('account', 'debtors').like('description', 'Part payment:%')
          const paid = Math.round((parts ?? []).reduce((s: number, p: any) => s + Number(p.credit || 0), 0) * 100) / 100
          active = { monthly: Number(m.max_amount_cents || 0) / 100, day: m.debit_day ?? null, paid }
        }
      }
    } catch (e) { console.error('recurring status lookup failed', r.id, (e as Error).message) }
    if (confirmMandateId && !active) { skipped++; continue }
    if (active) { bonus = null; recurringLabel = null; recurringMonthly = null }
    const invoiceTotal = Math.round((Number(r.amount) + (active?.paid ?? 0)) * 100) / 100
    const accountUrl = club.subdomain ? `https://${club.subdomain}.squashhub.co.za/my-account` : 'https://squashhub.co.za/my-account'

    // Invoice date = the renewal date (or today when sent after it); the due date is the last day to pay.
    const issueDate = renewalInvoiceDate(todaySA, (r as any).invoice_renewal_date ?? r.invoice_due_date)
    try {
      const payNowUrl = !active && payNowGateway(club) ? await invoicePayUrl(r.id, club.subdomain) : undefined
      // Private link to set up the monthly payment without signing in (needs the member's own login to exist).
      const recurringSetupUrl = recurringLabel && cm.user_id ? await invoiceRecurringUrl(r.id, club.subdomain) : undefined
      let attachments: { filename: string; content: Uint8Array }[] | undefined
      try {
        pdfAttempts++
        const pdfBytes = await buildInvoicePdf({
          clubName: club.name, clubEmail: club.email, clubPhone: club.phone, logoUrl: club.logo_url,
          memberName: cm.name, invoiceNumber: r.invoice_number, issueDate: longDate(issueDate), dueDate: active ? null : longDate(r.invoice_due_date),
          description: r.fee_label, amount: invoiceTotal, paid: active?.paid,
          recurringNote: active ? recurringPdfNote(active) : undefined, bankName: secrets.bank_name,
          bankAccountName: secrets.bank_account_name, bankAccountNumber: secrets.bank_account_number,
          bankBranchCode: secrets.bank_branch_code, reference: r.invoice_number || secrets.bank_reference, payNowUrl,
        })
        attachments = [{ filename: `Invoice-${r.invoice_number || r.id}.pdf`, content: pdfBytes }]
      } catch (e) { console.error('invoice pdf failed', r.id, (e as Error).message) }
      if (attachments) {
        const wait = attachmentGapWaitMs(lastAttachmentSendAt, Date.now())
        if (wait > 0) await new Promise((res) => setTimeout(res, wait))
        lastAttachmentSendAt = Date.now()
      }
      const sendResult = await sendAppEmail({
        attachments,
        templateName: 'membership-renewal-invoice',
        recipientEmail: testEmail || cm.email,
        clubId: cm.club_id,
        waitForClubMailbox: !testEmail && !confirmMandateId,
        idempotencyKey: testEmail ? `renewal-invoice-test-${r.id}-${Date.now()}` : confirmMandateId ? `recurring-setup-${confirmMandateId}-${r.id}` : `renewal-invoice-${r.id}`,
        templateData: {
            memberName: cm.name,
            clubName: club.name,
            invoiceNumber: r.invoice_number,
            feeLabel: r.fee_label,
            amount: invoiceTotal,
            issueDate: longDate(issueDate),
            dueDate: longDate(r.invoice_due_date),
            bankName: secrets.bank_name,
            bankAccountName: secrets.bank_account_name,
            bankAccountNumber: secrets.bank_account_number,
            bankBranchCode: secrets.bank_branch_code,
          bankReference: r.invoice_number || secrets.bank_reference,
          payNowUrl,
          paymentUrl: accountUrl,
          earlyBonusPercent: bonus?.percent,
          earlyBonusPayBy: bonus?.payBy,
          earlyBonusAmount: bonus?.amount,
          recurringLabel: recurringLabel ?? undefined,
          recurringUrl: recurringLabel ? `${accountUrl}#recurring-payments` : undefined,
          recurringSetupUrl,
          recurringMonthlyFee: recurringMonthly ?? undefined,
          recurringActiveMonthly: active?.monthly,
          recurringActiveDay: active?.day ?? undefined,
          paidSoFar: active?.paid || undefined,
          balance: active ? Number(r.amount) : undefined,
        },
      })
      if (!sendResult.ok && sendResult.deferred) { fullClubs.add(cm.club_id); waitingIds.push(r.id); continue }
      if (!sendResult.ok) throw new Error(sendResult.error)
      // A test copy also hands its links back to the finance administrator who sent it, for checking.
      if (testEmail) { sent++; testLinks = { payNowUrl, recurringSetupUrl }; continue }

      // The invoice had already been emailed: this was only the set-up confirmation.
      if (confirmMandateId && (r as any).invoice_email_status === 'sent') { sent++; continue }

      // Atomic: posts member sub-ledger debit AND triggers GL (Dr Debtors / Cr Income)
      const { error: issueErr } = await supabase.rpc('issue_member_invoice', {
        _fee_payment_id: r.id,
      })
      if (issueErr) throw issueErr

      await supabase
        .from('club_member_fee_payments')
        .update({
          invoice_email_status: 'sent',
          invoice_email_sent_at: new Date().toISOString(),
        })
        .eq('id', r.id)

      sent++
    } catch (e) {
      console.error('send failed for', r.id, e)
      if (testEmail || (confirmMandateId && (r as any).invoice_email_status === 'sent')) { failed++; continue }
      await supabase
        .from('club_member_fee_payments')
        .update({ invoice_email_status: 'failed' })
        .eq('id', r.id)
      failed++
    }
  }

  // Invoices an administrator asked to send now but which must wait for the club's email pace
  // are released to the hourly send, so nobody has to press Send again.
  if (waitingIds.length && onlyIds) {
    const { error: relErr } = await supabase.from('club_member_fee_payments').update({ invoice_send_date: today })
      .in('id', waitingIds).eq('invoice_email_status', 'pending').or(`invoice_send_date.is.null,invoice_send_date.gt.${today}`)
    if (relErr) console.error('release to hourly send failed', relErr.message)
  }

  // The unattended send hands the rest to a fresh request, so one morning clears the queue.
  // Only after real progress, and a bounded number of times, so it can never loop on its own.
  if (remaining > 0 && !onlyIds && !testEmail && sent > 0 && continued < MAX_CONTINUATIONS) {
    const next = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-renewal-invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
      body: JSON.stringify({ continued: continued + 1 }),
    }).then((res) => res.body?.cancel()).catch((e) => console.error('continuation failed', (e as Error).message))
    try { (globalThis as any).EdgeRuntime?.waitUntil?.(next) } catch (_) { /* best effort */ }
  }

  return new Response(JSON.stringify({ checked: rows?.length ?? 0, sent, failed, skipped, waiting: waitingIds.length, remaining, test_links: testLinks }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status: 200,
  })
})

/** Unpaid membership invoices on the member account that an active recurring payment is paying off. */
async function confirmationInvoiceIds(supabase: any, mandateId: string): Promise<string[]> {
  const { data: m } = await supabase.from('stitch_mandates').select('club_id, club_member_id, fee_category_id, status').eq('id', mandateId).maybeSingle()
  if (!m || m.status !== 'active') return []
  let categoryId = m.fee_category_id
  if (!categoryId) {
    const { data: cm } = await supabase.from('club_members').select('fee_category_id').eq('id', m.club_member_id).maybeSingle()
    categoryId = cm?.fee_category_id
  }
  if (!categoryId) return []
  const { data: cat } = await supabase.from('member_fee_categories').select('name').eq('id', categoryId).eq('club_id', m.club_id).maybeSingle()
  if (!cat?.name) return []
  const { data: rows } = await supabase.from('club_member_fee_payments').select('id, fee_label')
    .eq('club_member_id', m.club_member_id).eq('fee_type', 'renewal').eq('paid', false)
    .not('invoice_issued_at', 'is', null).not('invoice_number', 'is', null)
  return (rows ?? []).filter((r: any) => String(r.fee_label || '').endsWith(` — ${cat.name}`)).map((r: any) => r.id)
}

function recurringPdfNote(a: { monthly: number; day: number | null }): string {
  const amt = 'R ' + a.monthly.toFixed(2)
  return `Your monthly card payment is set up. ${amt} is collected from your card${a.day ? ` on day ${a.day} of each month` : ' each month'}\nuntil this invoice is paid. No other payment is needed.`
}
