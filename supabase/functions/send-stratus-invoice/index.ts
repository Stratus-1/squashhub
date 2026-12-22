// send-stratus-invoice
// Super Admin only. Emails a fixed Stratus invoice to a club's office bearers
// with a 60-day signed download link (the managed email API has no attachments).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { sendAppEmail } from '../_shared/send-app-email.ts';
import { platformSignature, STRATUS_LOGO_URL } from '../_shared/platform-signature.ts';
import { renderTemplateEmail } from '../_shared/transactional-email-templates/send-email.ts';
import { z } from 'npm:zod@3.23.8';
import { ATTACHMENT_EMAIL_GAP_MS } from '../_shared/club-smtp-pace.ts';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const INVOICES: Record<string, { path: string; filename: string; title: string; recipients: { first: string; email: string }[]; body: string }> = {
  'nsc-10059': {
    path: 'nsc/Stratus_Invoice_10059_Nelspruit_Squash_Club.pdf',
    filename: 'Stratus_Invoice_10059_Nelspruit_Squash_Club.pdf',
    title: 'Invoice 10059 – SquashHub training (Nelspruit Squash Club)',
    recipients: [
      { first: 'Susan', email: 'sue.crafford@gmail.com' },
      { first: 'Rachel', email: 'ubuntu.poolcovers@yahoo.com' },
    ],
    body: [
      `Please find invoice 10059 from Stratus Software Solutions (Pty) Ltd for SquashHub training for Nelspruit Squash Club on Monday, 30 November 2026.`,
      `Amount due: R2,500.00 (no VAT)`,
      `PAYMENT DETAILS\nCapitec Business – Stratus Software Solutions (Pty) Ltd\nAccount no: 1055429557 (Current)\nBranch code: 450105\nReference: 10059 – Nelspruit Squash Club\nPlease email proof of payment to admin@stratsol.co.za.`,
      `Use the button below to download the invoice as a PDF. The link works for 60 days.`,
      `QUESTIONS?\nThis email comes from a no-reply address, so please don't reply here.\n• Email support@squashhub.co.za\n• WhatsApp us on 083 375 9003`,
    ].join('\n\n'),
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: auth } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
  if (!auth?.user) return json({ error: 'Please sign in' }, 401);
  const { data: ok } = await admin.rpc('is_platform_admin', { _user_id: auth.user.id });
  if (!ok) return json({ error: 'Super Admin only' }, 403);
  const body = await req.json().catch(() => ({}));
  // Fixed owner-approved CSIR invoice; no caller-selected recipients, content or files.
  if (body?.invoice === 'csir-10060-test' || body?.invoice === 'csir-10060-committee') {
    const input = z.object({ invoice: z.enum(['csir-10060-test', 'csir-10060-committee']), pdf: z.string().min(1).max(1000000) }).strict().safeParse(body);
    if (!input.success) return json({ error: 'Invalid invoice test request' }, 400);
    const { data: member } = await admin.from('club_members').select('email')
      .eq('id', '815bf120-6261-4455-b9ad-837313233a88').eq('club_id', 'e41098d4-9b19-4fc0-a082-d43ac13ff32b').maybeSingle();
    if (member?.email !== 'willemp75@gmail.com' || auth.user.email !== member.email) return json({ error: 'This test copy is for Willem only' }, 403);
    let pdf: Uint8Array;
    try { pdf = Uint8Array.from(atob(input.data.pdf), c => c.charCodeAt(0)); } catch { return json({ error: 'Invalid PDF encoding' }, 400); }
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pdf))).map(b => b.toString(16).padStart(2, '0')).join('');
    if (digest !== 'a20f39005acb0861b93c8c4a34c9aef28af2a4accba2b1fdbe84ee64acd774f7') return json({ error: 'PDF does not match the approved invoice' }, 400);
    const committee = input.data.invoice === 'csir-10060-committee';
    let recipients = [member.email];
    if (committee) {
      const { data: members, error: membersError } = await admin.from('club_members').select('id,email,status')
        .eq('club_id', 'e41098d4-9b19-4fc0-a082-d43ac13ff32b')
        .in('id', ['523aefd1-5654-4f67-ba0f-61426eb21144', '617ffd96-6d4e-4075-97e3-0ce0ff553afe', '815bf120-6261-4455-b9ad-837313233a88', 'a489085f-f59b-4cb5-b5c6-690a8680329b', 'b8ed620d-c48a-41db-a8c3-4124348ce281']);
      const { data: club, error: clubError } = await admin.from('clubs').select('email').eq('id', 'e41098d4-9b19-4fc0-a082-d43ac13ff32b').single();
      if (membersError || clubError || members?.length !== 5 || members.some(m => m.status !== 'active' || !z.string().email().safeParse(m.email).success) || club?.email?.toLowerCase() !== 'csir.squash@gmail.com') return json({ error: 'Could not verify approved committee and club recipients' }, 400);
      recipients = [...new Map([...members.map(m => m.email), club.email].map(email => [email.toLowerCase(), email])).values()];
    }
    const event = committee ? 'stratus-csir-10060-committee-final-approved-v5' : 'stratus-csir-10060-willem-final-signature-v4';
    const template = committee ? 'stratus-invoice-final' : 'stratus-invoice-review';
    const { data: prior, error: priorError } = await admin.from('email_send_log').select('id,recipient_email').eq('template_name', template).eq('status', 'sent').contains('metadata', { event }).limit(100);
    if (priorError) return json({ error: 'Could not verify prior sends' }, 500);
    const alreadySent = new Set((prior ?? []).map(row => row.recipient_email.toLowerCase()));
    const keys = ['platform_smtp_host', 'platform_smtp_port', 'platform_smtp_user', 'platform_smtp_pass', 'platform_sender_email', 'platform_sender_name', 'platform_reply_to_email'];
    const { data: settings, error: settingsError } = await admin.from('app_settings').select('key,value').in('key', keys);
    if (settingsError) return json({ error: 'Could not load platform mail settings' }, 500);
    const s = Object.fromEntries((settings ?? []).map(r => [r.key, String(r.value ?? '')]));
    const port = Number(s.platform_smtp_port) || 587;
    if (!s.platform_smtp_host || !s.platform_smtp_user || !s.platform_smtp_pass || !s.platform_sender_email || ![25,465,587,2525].includes(port)) return json({ error: 'Platform mailbox is not configured' }, 400);
    const rendered = await renderTemplateEmail('club-notification', {
      clubName: 'Stratus Software Solutions (Pty) Ltd', clubLogoUrl: STRATUS_LOGO_URL,
      title: 'CSIR Squash Club – Equipment invoice',
      messageBody: 'Dear Grant and CSIR Committee,\n\nPlease find attached the invoice for four Shelly 1 Gen3 units, one wireless mouse and one printed A3 club poster.\n\nWe have provided CSIR with a 27% discount on the Shelly units.',
      signatureHtml: platformSignature('Kind regards,'),
    });
    const nodemailer = await import('npm:nodemailer@6.9.14');
    const transport = nodemailer.default.createTransport({ host: s.platform_smtp_host, port, secure: port === 465, requireTLS: port === 587, auth: { user: s.platform_smtp_user, pass: s.platform_smtp_pass }, connectionTimeout: 15000, socketTimeout: 30000 });
    const results = [];
    try {
      for (const recipient of recipients) {
        if (alreadySent.has(recipient.toLowerCase())) { results.push({ recipient, sent: true, already_sent: true }); continue; }
        if (results.some(r => r.sent && !r.already_sent)) await new Promise(resolve => setTimeout(resolve, ATTACHMENT_EMAIL_GAP_MS));
        const info = await transport.sendMail({ from: `${s.platform_sender_name || 'SquashHub'} <${s.platform_sender_email}>`, to: recipient, replyTo: s.platform_reply_to_email || undefined, subject: rendered.subject, html: rendered.html, text: rendered.text, attachments: [{ filename: 'Stratus_Invoice_10060_CSIR_Squash_Club.pdf', content: pdf, contentType: 'application/pdf' }] });
        if (!info.accepted?.some(email => email.toLowerCase() === recipient.toLowerCase())) { results.push({ recipient, sent: false }); break; }
        const { error: logError } = await admin.from('email_send_log').insert({ template_name: template, recipient_email: recipient, status: 'sent', metadata: { event, via: 'platform_smtp', attachment_sha256: digest, message_id: info.messageId } });
        results.push({ recipient, sent: true, attachment: true, message_id: info.messageId, log_recorded: !logError });
        if (logError) return json({ sent: false, results, error: 'Mail accepted but audit failed; check before retrying' }, 500);
      }
      return json({ sent: results.length === recipients.length && results.every(r => r.sent), results });
    } catch {
      return json({ sent: false, results, error: 'Platform mail send failed; check logs before retrying' }, 502);
    } finally { transport.close(); }
  }
  const inv = INVOICES[String(body?.invoice ?? '')];
  if (!inv) return json({ error: 'Unknown invoice' }, 400);
  const { data: signed, error } = await admin.storage.from('platform-invoices')
    .createSignedUrl(inv.path, 60 * 24 * 3600, { download: inv.filename });
  if (error || !signed) return json({ error: error?.message || 'no link' }, 500);
  const results = [];
  for (const r of inv.recipients) {
    const res = await sendAppEmail({
      templateName: 'club-notification', recipientEmail: r.email,
      idempotencyKey: `stratus-invoice-${body.invoice}-${r.email}`,
      templateData: { clubName: 'SquashHub', title: inv.title, messageBody: `Hi ${r.first},\n\n${inv.body}`,
        url: signed.signedUrl, ctaLabel: 'Download invoice (PDF)', clubLogoUrl: STRATUS_LOGO_URL,
        signatureHtml: platformSignature('Kind regards,') },
    });
    results.push({ email: r.email, ...res });
  }
  return json({ results });
});
