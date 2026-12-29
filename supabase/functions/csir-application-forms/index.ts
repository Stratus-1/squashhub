import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { sendAppEmail } from '../_shared/send-app-email.ts';
import { buildCsirAccessPdf, buildCsirMembershipPdf, type CsirFormDetails } from './pdf.ts';

const BUCKET = 'csir-application-forms';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const token = z.string().regex(/^[0-9a-f]{48}$/);
const text = (max: number) => z.string().trim().max(max);
const detailsSchema = z.object({
  fullNames: text(120), surname: text(80), cellphone: text(40), email: z.string().trim().email().max(254),
  gender: z.enum(['M', 'F']), memberType: z.enum(['csir_employee', 'non_csir']),
  medicalAidName: text(120).default(''), medicalAidNumber: text(80).default(''),
  nextOfKinName: text(120), nextOfKinSurname: text(80), nextOfKinRelationship: text(80),
  nextOfKinPhone: text(40), nextOfKinEmail: z.union([z.literal(''), z.string().trim().email().max(254)]).default(''),
  rsaIdNumber: z.union([z.literal(''), z.string().trim().regex(/^\d{13}$/)]).default(''),
  passportNumber: text(40).default(''), csirCardNumber: text(60).default(''), csirDepartment: text(160).default(''),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guardianName: text(160).default(''), applicantUnder18: z.boolean().default(false),
});
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('load'), token }),
  z.object({ action: z.literal('submit'), token, details: detailsSchema, accepted: z.literal(true),
    signature: z.string().max(4_000_000), guardianSignature: z.string().max(4_000_000).default('') }),
  z.object({ action: z.literal('file'), token, kind: z.enum(['membership', 'access']) }),
  z.object({ action: z.literal('committee-file'), submissionId: z.string().uuid(), kind: z.enum(['membership', 'access']) }),
  z.object({ action: z.literal('send-committee'), submissionId: z.string().uuid() }),
]);

type Admin = ReturnType<typeof createClient>;
const admin = () => createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
const sha256 = async (value: string) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const johannesburgDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

function ageFromDob(dob: string | null, today = johannesburgDate()) {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const birth = new Date(`${dob}T00:00:00Z`), now = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(birth.getTime()) || birth > now) return null;
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  if (now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate())) age--;
  return age >= 0 && age < 120 ? age : null;
}
function dobFromSaId(id: string | null) {
  const m = /^(\d{2})(\d{2})(\d{2})\d{7}$/.exec(id ?? ''); if (!m) return null;
  const yy = Number(m[1]), nowYY = Number(johannesburgDate().slice(2, 4));
  return `${String(yy <= nowYY ? 2000 + yy : 1900 + yy).padStart(4, '0')}-${m[2]}-${m[3]}`;
}
function splitName(name: string | null) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return { fullNames: parts.slice(0, -1).join(' ') || parts[0] || '', surname: parts.length > 1 ? parts.at(-1)! : '' };
}
function genderValue(g: string | null) {
  const v = (g ?? '').toLowerCase();
  return ['men', 'male', 'm'].includes(v) ? 'M' : ['ladies', 'female', 'f'].includes(v) ? 'F' : '';
}
async function submissionForToken(db: Admin, rawToken: string) {
  const { data, error } = await db.from('csir_membership_form_submissions').select('*')
    .eq('token_hash', await sha256(rawToken)).maybeSingle();
  if (error) throw error;
  return data as any;
}
async function memberFor(db: Admin, memberId: string) {
  const { data, error } = await db.from('club_members')
    .select('id,club_id,name,email,phone,gender,id_number,person_id,is_pending_approval,role,join_source,join_kind,applied_at')
    .eq('id', memberId).maybeSingle();
  if (error || !data) throw new Error('Application not found');
  return data as any;
}
async function clubFor(db: Admin, clubId: string) {
  const { data } = await db.from('clubs').select('id,name,subdomain,email').eq('id', clubId).maybeSingle();
  return data as any;
}
async function guardianRequired(db: Admin, member: any) {
  let dob: string | null = null;
  if (member.person_id) {
    const { data } = await db.from('people_private').select('date_of_birth').eq('person_id', member.person_id).maybeSingle();
    dob = data?.date_of_birth ?? null;
  }
  const age = ageFromDob(dob) ?? ageFromDob(dobFromSaId(member.id_number));
  return { required: age !== null && age < 18, ageKnown: age !== null };
}
function decodeSignature(dataUrl: string) {
  const m = /^data:image\/(png|jpeg|jpg);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new HttpError(400, 'Please draw your signature or upload a PNG or JPG image.');
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length < 200) throw new HttpError(400, 'Please sign inside the signature box.');
  if (bytes.length > 3_000_000) throw new HttpError(400, 'The signature image is too large.');
  return { bytes, contentType: m[1] === 'png' ? 'image/png' : 'image/jpeg' };
}
async function templateFile(db: Admin, kind: 'membership' | 'access') {
  const path = kind === 'membership' ? 'templates/membership-2027.pdf' : 'templates/access-card.pdf';
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error('The CSIR form template is not available.');
  return new Uint8Array(await data.arrayBuffer());
}
async function signedFile(db: Admin, path: string | null, filename: string) {
  if (!path) return null;
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 3600, { download: filename });
  if (error) throw error;
  return data?.signedUrl ?? null;
}
async function filesFor(db: Admin, s: any) {
  if (s.status !== 'submitted') return { membership: null, access: null };
  return {
    membership: await signedFile(db, s.membership_pdf_path, `CSIR_Sports_Club_Membership_${s.form_year}.pdf`),
    access: await signedFile(db, s.access_pdf_path, 'CSIR_Access_Card_Application.pdf'),
  };
}
async function committeeAllowed(db: Admin, req: Request, clubId: string) {
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!jwt) return false;
  const { data: { user } } = await db.auth.getUser(jwt);
  if (!user) return false;
  const { data, error } = await db.rpc('is_club_admin_or_permitted', { _user_id: user.id, _club_id: clubId, _permission: 'members.approve' });
  return !error && data === true;
}

async function sendCommittee(db: Admin, s: any, member: any) {
  const { data: setting } = await db.from('app_settings').select('value').eq('key', 'csir_membership_forms_live').maybeSingle();
  if (setting?.value !== 'true') return { sent: false, held: true, message: 'Committee delivery is held until the CSIR form email switch is turned on.' };
  const { data: smtp } = await db.from('club_secrets').select('smtp_host,smtp_port,smtp_user,smtp_pass,sender_email').eq('club_id', s.club_id).maybeSingle();
  if (!smtp?.smtp_host || !smtp?.smtp_user || !smtp?.smtp_pass || !smtp?.sender_email || ![25, 465, 587, 2525].includes(Number(smtp.smtp_port) || 587)) {
    return { sent: false, message: 'The club mailbox is not configured for PDF attachments. Please ask Super Admin to check the club email setup.' };
  }
  const { data: recipients, error: recipientsError } = await db.rpc('_csir_membership_form_committee_recipients', { p_club_id: s.club_id });
  if (recipientsError) throw recipientsError;
  let targets = (recipients ?? []) as any[];
  if (!targets.length) {
    const club = await clubFor(db, s.club_id);
    if (club?.email?.includes('@')) targets = [{ club_member_id: null, name: 'CSIR Squash committee', email: club.email }];
  }
  if (!targets.length) return { sent: false, message: 'No committee email address is available.' };
  const [membershipFile, accessFile] = await Promise.all([
    db.storage.from(BUCKET).download(s.membership_pdf_path), db.storage.from(BUCKET).download(s.access_pdf_path),
  ]);
  if (membershipFile.error || accessFile.error || !membershipFile.data || !accessFile.data) throw new Error('The signed PDFs could not be read for emailing.');
  const attachments = [
    { filename: `CSIR_Sports_Club_Membership_${s.form_year}.pdf`, content: new Uint8Array(await membershipFile.data.arrayBuffer()), contentType: 'application/pdf' },
    { filename: 'CSIR_Access_Card_Application.pdf', content: new Uint8Array(await accessFile.data.arrayBuffer()), contentType: 'application/pdf' },
  ];
  const club = await clubFor(db, s.club_id);
  const sentTo: string[] = []; const failures: string[] = [];
  for (const r of targets) {
    const result = await sendAppEmail({
      templateName: 'club-notification', recipientEmail: r.email, clubId: s.club_id, replyTo: member.email || undefined,
      waitForClubMailbox: true, idempotencyKey: `csir-forms-${s.id}-${r.club_member_id ?? 'club'}`,
      attachments,
      templateData: {
        clubName: club?.name || 'CSIR Squash', title: `Signed CSIR forms – ${member.name}`,
        recipientName: r.name || 'Committee member',
        messageBody: `${member.name} has completed and electronically signed the CSIR Sports Club Membership Application Form ${s.form_year} and the Application for Access ID Card. Both signed PDFs are attached.\n\nThese documents contain personal information. Please store them securely and use them only for the membership and access-card process.`,
        url: 'https://csi.squashhub.co.za/club-admin?tab=members&filter=pending', ctaLabel: 'Open membership applications',
      },
    });
    if (result.ok && result.sent) sentTo.push(r.email); else failures.push((result as any).error || (result as any).reason || 'not sent');
  }
  const update = {
    committee_emailed_at: failures.length === 0 ? new Date().toISOString() : null,
    committee_recipients: sentTo, email_error: failures.length ? failures.join('; ').slice(0, 1000) : null,
  };
  await db.from('csir_membership_form_submissions').update(update).eq('id', s.id);
  return { sent: failures.length === 0, recipients: sentTo, message: failures.length ? `Some committee emails were not sent: ${failures[0]}` : 'Signed forms emailed to the squash committee.' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const url = new URL(req.url);
  const db = admin();
  if (req.method === 'GET' && url.searchParams.get('action') === 'blank') {
    const kind = url.searchParams.get('kind') === 'access' ? 'access' : 'membership';
    const bytes = await templateFile(db, kind);
    return new Response(bytes, { headers: { ...corsHeaders, 'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${kind === 'access' ? 'CSIR_Access_Card_Application.pdf' : 'CSIR_Sports_Club_Membership_Form2027.pdf'}"` } });
  }
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Please check the information and try again.', fields: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;
  try {
    if (body.action === 'committee-file' || body.action === 'send-committee') {
      const { data: s, error } = await db.from('csir_membership_form_submissions').select('*').eq('id', body.submissionId).maybeSingle();
      if (error || !s) return json({ error: 'Form submission not found' }, 404);
      if (!await committeeAllowed(db, req, s.club_id)) return json({ error: 'You do not have permission to view these forms.' }, 403);
      const member = await memberFor(db, s.club_member_id);
      if (body.action === 'send-committee') {
        if (s.status !== 'submitted') return json({ error: 'The applicant has not signed the forms yet.' }, 400);
        return json(await sendCommittee(db, s, member));
      }
      const path = body.kind === 'membership' ? s.membership_pdf_path : s.access_pdf_path;
      const signed = await signedFile(db, path, body.kind === 'membership' ? `CSIR_Sports_Club_Membership_${s.form_year}.pdf` : 'CSIR_Access_Card_Application.pdf');
      if (!signed) return json({ error: 'The signed form is not available yet.' }, 404);
      return json({ url: signed });
    }

    const s = await submissionForToken(db, body.token);
    if (!s) return json({ error: 'This private form link is not valid. Please use the link from your application email.' }, 404);
    const member = await memberFor(db, s.club_member_id);
    const club = await clubFor(db, s.club_id);
    if (club?.subdomain !== 'csi') return json({ error: 'This form link is not valid.' }, 404);
    const guardian = await guardianRequired(db, member);
    if (body.action === 'file') {
      const path = body.kind === 'membership' ? s.membership_pdf_path : s.access_pdf_path;
      const signed = await signedFile(db, path, body.kind === 'membership' ? `CSIR_Sports_Club_Membership_${s.form_year}.pdf` : 'CSIR_Access_Card_Application.pdf');
      if (!signed) return json({ error: 'The signed form is not available yet.' }, 404);
      return json({ url: signed });
    }
    if (body.action === 'load') {
      const name = splitName(member.name);
      const savedFullId = /^\d{13}$/.test(member.id_number || '');
      return json({
        clubName: club?.name || 'CSIR Squash', formYear: s.form_year, status: s.status,
        committeeEmailedAt: s.committee_emailed_at, emailError: s.email_error,
        requiresGuardian: guardian.required, ageKnown: guardian.ageKnown, today: johannesburgDate(),
        fields: {
          ...name, cellphone: member.phone || '', email: member.email || '', gender: genderValue(member.gender),
          memberType: 'non_csir', medicalAidName: '', medicalAidNumber: '', nextOfKinName: '', nextOfKinSurname: '',
          nextOfKinRelationship: '', nextOfKinPhone: '', nextOfKinEmail: '', rsaIdNumber: '', passportNumber: '',
          csirCardNumber: '', csirDepartment: '', startDate: johannesburgDate(), guardianName: '', applicantUnder18: guardian.required,
          hasIdNumber: savedFullId, idNumberMasked: savedFullId ? `${'*'.repeat(9)}${String(member.id_number).slice(-4)}` : '',
        },
        files: await filesFor(db, s),
      });
    }

    if (s.status === 'submitted') return json({ error: 'These forms have already been signed. You can download them below.', files: await filesFor(db, s) }, 409);
    const d = body.details;
    const requiresGuardian = guardian.required || d.applicantUnder18;
    if (!d.fullNames || !d.surname || !d.cellphone || !d.nextOfKinName || !d.nextOfKinSurname || !d.nextOfKinRelationship || !d.nextOfKinPhone) {
      return json({ error: 'Please complete your name, cellphone and next-of-kin details.' }, 400);
    }
    if (d.memberType === 'csir_employee' && !d.csirDepartment) return json({ error: 'Please enter your CSIR cluster, portfolio or department.' }, 400);
    const rsaIdNumber = d.rsaIdNumber || (/^\d{13}$/.test(member.id_number || '') ? member.id_number : '');
    if (!/^\d{13}$/.test(rsaIdNumber) && !d.passportNumber) return json({ error: 'Enter your full 13-digit SA ID number or your passport number.' }, 400);
    if (requiresGuardian && (!d.guardianName || !body.guardianSignature)) return json({ error: 'A parent or guardian must enter their name and sign for an applicant under 18.' }, 400);
    const signature = decodeSignature(body.signature);
    const guardianSignature = requiresGuardian ? decodeSignature(body.guardianSignature) : null;
    const details: CsirFormDetails = { ...d, rsaIdNumber, signatureDate: johannesburgDate() };
    const base = `${s.club_id}/${s.club_member_id}/${s.id}`;
    const signaturePath = `${base}/signature.png`;
    const guardianPath = `${base}/guardian-signature.png`;
    const membershipPath = `${base}/membership-${s.form_year}.pdf`;
    const accessPath = `${base}/access-card.pdf`;
    const uploads = [
      db.storage.from(BUCKET).upload(signaturePath, signature.bytes, { contentType: signature.contentType, upsert: true }),
    ];
    if (guardianSignature) uploads.push(db.storage.from(BUCKET).upload(guardianPath, guardianSignature.bytes, { contentType: guardianSignature.contentType, upsert: true }));
    for (const result of await Promise.all(uploads)) if (result.error) throw result.error;
    const [membershipTemplate, accessTemplate] = await Promise.all([templateFile(db, 'membership'), templateFile(db, 'access')]);
    const [membershipPdf, accessPdf] = await Promise.all([
      buildCsirMembershipPdf(details, signature.bytes, guardianSignature?.bytes, membershipTemplate),
      buildCsirAccessPdf(details, signature.bytes, accessTemplate),
    ]);
    const pdfUploads = await Promise.all([
      db.storage.from(BUCKET).upload(membershipPath, membershipPdf, { contentType: 'application/pdf', upsert: true }),
      db.storage.from(BUCKET).upload(accessPath, accessPdf, { contentType: 'application/pdf', upsert: true }),
    ]);
    for (const result of pdfUploads) if (result.error) throw result.error;
    const { data: saved, error: saveError } = await db.from('csir_membership_form_submissions').update({
      status: 'submitted', details: { ...details }, signature_path: signaturePath,
      guardian_signature_path: guardianSignature ? guardianPath : null,
      membership_pdf_path: membershipPath, access_pdf_path: accessPath, submitted_at: new Date().toISOString(), email_error: null,
    }).eq('id', s.id).eq('status', 'pending').select('*').maybeSingle();
    if (saveError || !saved) throw saveError || new Error('These forms were already submitted.');
    await db.from('audit_events').insert({
      club_id: s.club_id, actor_label: 'csir-application-link', entity_type: 'club_member', entity_id: member.id,
      action: 'csir_membership_forms_submitted', reason: 'New applicant completed and signed the CSIR membership and access-card forms',
      after_data: { submission_id: s.id, form_year: s.form_year, guardian_signed: !!guardianSignature },
    });
    const email = await sendCommittee(db, saved, member);
    return json({ ok: true, status: 'submitted', committeeEmail: email, files: await filesFor(db, saved) });
  } catch (e) {
    console.error('CSIR application forms error', { message: (e as Error).message });
    return json({ error: (e as Error).message || 'The forms could not be saved. Please try again.' }, 500);
  }
});
