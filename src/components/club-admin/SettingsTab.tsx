import { useState, useEffect } from "react";
import DOMPurify from "dompurify";
import { Club, useUpdateClub } from "@/hooks/use-club";
import { useClubSecrets, useUpdateClubSecrets } from "@/hooks/use-club-secrets";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ShieldAlert, Hash, Mail, PenLine } from "lucide-react";
import { SuspensionRulesPanel } from "./SuspensionRulesPanel";
import { EditLock, useEditLock } from "./setup/EditLock";
import { SetupSteps, SetupStepNav, type SetupStep } from "./setup/SetupSteps";
import { SuspendedMembersPanel } from "./SuspendedMembersPanel";



export function SettingsTab({ club, clubId }: { club: Club; clubId: string }) {
  const { user } = useAuth();
  const updateClub = useUpdateClub();
  const { data: secrets } = useClubSecrets(clubId);
  const updateSecrets = useUpdateClubSecrets();
  const [sendingTest, setSendingTest] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState(user?.email || "");
  const [prefixUnlocked, setPrefixUnlocked] = useState(false);
  const [step, setStep] = useState("numbering");

  const [form, setForm] = useState({
    member_number_prefix: club.member_number_prefix || "",
    member_number_length: club.member_number_length ?? 4,
    member_number_start: club.member_number_start ?? 1,
    member_number_plain: club.member_number_plain ?? false,
    auto_number_existing_onboarding: (club as any).auto_number_existing_onboarding ?? false,
    challenge_levels_up: club.challenge_levels_up ?? 2,
    sender_email: "",
    sender_name: "",
    smtp_host: "",
    smtp_port: "" as string | number,
    smtp_user: "",
    smtp_pass: "",
    email_pace: "auto" as "auto" | "none" | "custom",
    email_pace_per_hour: "" as string | number,
    email_signature_html: (club as any).email_signature_html || "",
    email_disclaimer: (club as any).email_disclaimer || "This email and any attachments are confidential and intended solely for the addressee. If you are not the intended recipient, please notify the sender and delete this email.",
  });

  // Populate SMTP fields from secrets when loaded
  useEffect(() => {
    if (secrets) {
      setForm(p => ({
        ...p,
        sender_email: secrets.sender_email || "",
        sender_name: secrets.sender_name || "",
        smtp_host: secrets.smtp_host || "",
        smtp_port: secrets.smtp_port ?? "",
        smtp_user: secrets.smtp_user || "",
        smtp_pass: secrets.smtp_pass || "",
        email_pace: (secrets.smtp_hourly_limit == null ? "auto" : secrets.smtp_hourly_limit === 0 ? "none" : "custom") as "auto" | "none" | "custom",
        email_pace_per_hour: (secrets.smtp_hourly_limit ? secrets.smtp_hourly_limit : "") as string | number,
      }));
    }
  }, [secrets]);

  const resetForm = () => {
    setForm({
      member_number_prefix: club.member_number_prefix || "",
      member_number_length: club.member_number_length ?? 4,
      member_number_start: club.member_number_start ?? 1,
      member_number_plain: club.member_number_plain ?? false,
      auto_number_existing_onboarding: (club as any).auto_number_existing_onboarding ?? false,
      challenge_levels_up: club.challenge_levels_up ?? 2,
      sender_email: secrets?.sender_email || "",
      sender_name: secrets?.sender_name || "",
      smtp_host: secrets?.smtp_host || "",
      smtp_port: (secrets?.smtp_port ?? "") as string | number,
      smtp_user: secrets?.smtp_user || "",
      smtp_pass: secrets?.smtp_pass || "",
      email_pace: (secrets?.smtp_hourly_limit == null ? "auto" : secrets?.smtp_hourly_limit === 0 ? "none" : "custom") as "auto" | "none" | "custom",
      email_pace_per_hour: (secrets?.smtp_hourly_limit ? secrets?.smtp_hourly_limit : "") as string | number,
      email_signature_html: (club as any).email_signature_html || "",
      email_disclaimer: (club as any).email_disclaimer || "This email and any attachments are confidential and intended solely for the addressee. If you are not the intended recipient, please notify the sender and delete this email.",
    });
  };

  const numberingLock = useEditLock(resetForm);
  const emailLock = useEditLock(resetForm);
  const signatureLock = useEditLock(resetForm);

  // ClubAdmin first supplies a small club projection, then its full record.
  // Refresh the saved numbering fields when that record arrives, but never
  // overwrite an admin's in-progress edits.
  useEffect(() => {
    if (numberingLock.editing) return;
    setForm(p => {
      const next = {
        member_number_prefix: club.member_number_prefix || "",
        member_number_length: club.member_number_length ?? 4,
        member_number_start: club.member_number_start ?? 1,
        member_number_plain: club.member_number_plain ?? false,
        auto_number_existing_onboarding: (club as any).auto_number_existing_onboarding ?? false,
      };
      if (
        p.member_number_prefix === next.member_number_prefix
        && p.member_number_length === next.member_number_length
        && p.member_number_start === next.member_number_start
        && p.member_number_plain === next.member_number_plain
        && p.auto_number_existing_onboarding === next.auto_number_existing_onboarding
      ) return p;
      return { ...p, ...next };
    });
  }, [
    club.member_number_prefix,
    club.member_number_length,
    club.member_number_start,
    club.member_number_plain,
    (club as any).auto_number_existing_onboarding,
    numberingLock.editing,
  ]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  const setNumber = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(p => ({ ...p, [k]: parseInt(e.target.value) || 0 }));

  const handleSave = async (onDone?: () => void) => {
    try {
      // Save non-sensitive settings to clubs table
      await updateClub.mutateAsync({
        id: club.id,
        member_number_prefix: form.member_number_plain ? "" : form.member_number_prefix,
        member_number_length: form.member_number_length,
        member_number_start: form.member_number_start,
        member_number_plain: form.member_number_plain,
        auto_number_existing_onboarding: form.auto_number_existing_onboarding,
        challenge_levels_up: form.challenge_levels_up,
        email_signature_html: form.email_signature_html || null,
        email_disclaimer: form.email_disclaimer || null,
      } as any);

      // Email pace: blank = automatic, 0 = no limit, N = per hour.
      const paceNumber = Math.floor(Number(form.email_pace_per_hour));
      if (form.email_pace === "custom" && !(paceNumber >= 1)) {
        toast.error("Enter how many emails per hour, or choose Automatic or No limit");
        return;
      }
      // Save sensitive SMTP settings to club_secrets table
      await updateSecrets.mutateAsync({
        club_id: clubId,
        sender_email: form.sender_email || null,
        sender_name: form.sender_name || null,
        smtp_host: form.smtp_host || null,
        smtp_port: form.smtp_port === "" || form.smtp_port === 0 ? null : (parseInt(String(form.smtp_port)) || null),
        smtp_user: form.smtp_user || null,
        smtp_pass: form.smtp_pass || null,
        smtp_hourly_limit: form.email_pace === "none" ? 0 : form.email_pace === "custom" ? paceNumber : null,
      } as any);

      toast.success("Settings saved");
      onDone?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to save");
    }
  };

  // Email signatures need a genuinely small logo file: some mail clients ignore
  // width/height attributes and render the image at its natural size. So whenever
  // the signature is generated we downscale the club logo to a fixed email-safe
  // size (240px wide = 2x the 120px display size, for crisp retina rendering) and
  // store it as a separate copy — the original logo and website/app are untouched.
  const EMAIL_LOGO_WIDTH = 240;

  const buildEmailLogoUrl = async (logoUrl: string): Promise<string> => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("logo load failed"));
      img.src = logoUrl;
    });
    const scale = Math.min(1, EMAIL_LOGO_WIDTH / (img.naturalWidth || EMAIL_LOGO_WIDTH));
    const w = Math.max(1, Math.round((img.naturalWidth || EMAIL_LOGO_WIDTH) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || EMAIL_LOGO_WIDTH) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("logo encode failed"))), "image/png"),
    );
    const path = `${clubId}/logo-email.png`;
    const { error } = await supabase.storage
      .from("club-logos")
      .upload(path, blob, { upsert: true, contentType: "image/png" });
    if (error) throw error;
    const { data } = supabase.storage.from("club-logos").getPublicUrl(path);
    return `${data.publicUrl}?t=${Date.now()}`;
  };

  const generateSignature = async () => {
    const c: any = club;
    const name = c.name || "";
    const contact = c.contact_person_name || "";
    const email = c.email || "";
    const phone = c.phone || "";
    const address = c.address || "";
    let logo = c.logo_url || "";
    if (logo) {
      try {
        logo = await buildEmailLogoUrl(logo);
      } catch {
        // Fall back to the original logo URL — the width/height limits in the
        // markup below still constrain it in most mail clients.
        toast.warning("Could not resize the logo automatically — using the original image");
      }
    }
    // NOTE: disclaimer intentionally not embedded here — it is appended once
    // by the send pipeline (email-notifications / send-club-campaign) so it
    // doesn't appear twice in the final email.
    const html = `<table cellpadding="0" cellspacing="0" border="0" style="font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #1f2937; line-height: 1.5; border-collapse: collapse;">
  <tr>
    ${logo ? `<td width="120" style="width: 120px; padding: 0 12px 0 0; vertical-align: middle;"><img src="${logo}" alt="${name}" width="120" style="display: block; width: 120px; max-width: 120px; height: auto; max-height: 90px; object-fit: contain; border: 0; outline: none; text-decoration: none;" /></td>` : ""}
    <td style="vertical-align: top; border-left: 3px solid #1E3A5F; padding-left: 12px; width: 100%;">
      ${contact ? `<div style="font-weight: 700; font-size: 14px; color: #0f172a;">${contact}</div>` : ""}
      <div style="font-weight: 600; color: #1E3A5F; margin-top: 2px;">${name}</div>
      ${phone ? `<div style="margin-top: 6px;">📞 <a href="tel:${phone}" style="color: #1f2937; text-decoration: none;">${phone}</a></div>` : ""}
      ${email ? `<div>✉️ <a href="mailto:${email}" style="color: #1E3A5F; text-decoration: none;">${email}</a></div>` : ""}
      ${address ? `<div style="margin-top: 4px; color: #4b5563;">📍 ${address}</div>` : ""}
    </td>
  </tr>
</table>`;

    setForm(p => ({ ...p, email_signature_html: html }));
    toast.success("Signature generated — review the preview and click Save");
  };

  const copySignature = async () => {
    if (!form.email_signature_html) return;
    try {
      await navigator.clipboard.writeText(form.email_signature_html);
      toast.success("Signature HTML copied to clipboard");
    } catch {
      toast.error("Failed to copy");
    }
  };

  const handleSendTestEmail = async () => {
    if (!form.sender_email || !form.smtp_host || !form.smtp_user || !form.smtp_pass) {
      toast.error("Please fill in all SMTP fields before sending a test email");
      return;
    }
    setSendingTest(true);
    try {
      const { data, error } = await supabase.functions.invoke("email-notifications", {
        body: {
          action: "test",
          clubId,
          sender_name: form.sender_name || club.name,
          sender_email: form.sender_email,
          smtp_host: form.smtp_host,
          smtp_port: parseInt(String(form.smtp_port)) || 587,
          smtp_user: form.smtp_user,
          smtp_pass: form.smtp_pass,
          to: testEmailTo || user?.email,
        },
      });
      if (error) {
        // Surface the function's own explanation (wrong port, bad password, etc.)
        let detail = "";
        try {
          const body = await (error as any)?.context?.json?.();
          detail = body?.reason || body?.error || "";
        } catch { /* ignore */ }
        toast.error(detail || "Failed to send test email — check your SMTP settings");
        return;
      }
      if (data?.ok) {
        toast.success(`Test email sent to ${testEmailTo || user?.email}`);
      } else {
        toast.error(data?.reason || data?.error || "Failed to send test email — check your SMTP settings");
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      toast.error(msg || "Failed to send test email");
    } finally {
      setSendingTest(false);
    }
  };

  const steps: SetupStep[] = [
    { id: "numbering", label: "Member numbering", description: "Use imported numbers or set the prefix, length and starting number for new club member numbers.", complete: !!club.member_number_plain || !!club.member_number_prefix },
    { id: "email", label: "Email sending", description: "Connect the club's own mail server so notifications come from your address, not the platform default.", complete: !!secrets?.smtp_host && !!secrets?.sender_email },
    { id: "signature", label: "Signature", description: "Build the signature and disclaimer that get appended to every club email.", complete: !!(club as any).email_signature_html },
    { id: "arrears", label: "Arrears rules", description: "Decide when a member in arrears gets suspended, and see who is currently suspended.", complete: true },

  ];

  return (
    <div className="space-y-4 mt-4">
      <SetupSteps steps={steps} value={step} onChange={setStep} />

      {step === "arrears" && (
        <div className="space-y-6">
          <SuspensionRulesPanel club={club} />
          <SuspendedMembersPanel clubId={clubId} />
        </div>
      )}

      {step === "numbering" && (
        <div className="space-y-4">

          {/* Member Numbering */}
          <Card className="p-6 space-y-4">
            <h3 className="font-semibold">Member Numbering</h3>
            <p className="text-sm text-muted-foreground">Keep imported numbers or configure generated member numbers (e.g. WRT-0001).</p>
            <EditLock
              editing={numberingLock.editing}
              onEdit={numberingLock.edit}
              onCancel={numberingLock.cancel}
              onSave={() => handleSave(numberingLock.done)}
              saving={updateClub.isPending || updateSecrets.isPending}
              title="member numbering"
            >
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="plain-member-numbers" className="text-sm font-medium">
                  Use plain numbers from imported members
                </Label>
                <p className="text-xs text-muted-foreground">
                  Keep every imported number exactly as supplied. New members continue after the highest existing number, with no prefix. Existing numbers are never changed.
                </p>
              </div>
              <Switch
                id="plain-member-numbers"
                checked={form.member_number_plain}
                onCheckedChange={(checked) => setForm(p => ({
                  ...p,
                  member_number_plain: checked,
                  member_number_prefix: checked ? "" : p.member_number_prefix,
                }))}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {!form.member_number_plain && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label>Prefix</Label>
                    {(club.member_number_prefix || "").trim() !== "" && (
                      <button
                        type="button"
                        onClick={() => setPrefixUnlocked(u => !u)}
                        className="text-[11px] text-muted-foreground hover:text-foreground underline"
                      >
                        {prefixUnlocked ? "Lock" : "Unlock to edit"}
                      </button>
                    )}
                  </div>
                  <Input
                    value={form.member_number_prefix}
                    onChange={set("member_number_prefix")}
                    placeholder="e.g. WRT"
                    readOnly={(club.member_number_prefix || "").trim() !== "" && !prefixUnlocked}
                    className={(club.member_number_prefix || "").trim() !== "" && !prefixUnlocked ? "bg-muted cursor-not-allowed" : ""}
                  />
                  {(club.member_number_prefix || "").trim() !== "" && !prefixUnlocked && (
                    <p className="text-[11px] text-muted-foreground">Locked to prevent accidental changes. Unlock to edit.</p>
                  )}
                </div>
              )}
              <div className="space-y-1">
                <Label>Number Length (digits)</Label>
                <Input type="number" min={1} max={10} value={form.member_number_length} onChange={setNumber("member_number_length")} />
              </div>
              <div className="space-y-1">
                <Label>Start From {form.member_number_plain && "(if no numbered members)"}</Label>
                <Input type="number" min={0} value={form.member_number_start} onChange={setNumber("member_number_start")} />
              </div>
            </div>
            {form.member_number_plain ? (
              <p className="text-xs text-muted-foreground">
                New numbers: <span className="font-semibold text-foreground">highest existing number + 1</span>, without a prefix. Older prefixed imports count towards the highest number.
              </p>
            ) : form.member_number_prefix && (
              <p className="text-xs text-muted-foreground">
                Preview: <span className="font-mono font-semibold text-foreground">{form.member_number_prefix}-{String(form.member_number_start).padStart(form.member_number_length, "0")}</span>
              </p>
            )}
            <div className="flex items-start justify-between gap-4 pt-3 border-t">
              <div className="space-y-0.5">
                <Label htmlFor="auto-num-existing" className="text-sm font-medium">
                  Allocate to existing members onboarding who don't have a number yet
                </Label>
                <p className="text-xs text-muted-foreground">
                  When enabled, pre-existing members (admin-created or imported) without a club number
                  will be auto-allocated one when they complete the onboarding wizard.
                </p>
              </div>
              <Switch
                id="auto-num-existing"
                checked={form.auto_number_existing_onboarding}
                onCheckedChange={(v) => setForm(p => ({ ...p, auto_number_existing_onboarding: v }))}
              />
            </div>
            </EditLock>
          </Card>
        </div>
      )}

      {step === "email" && (
        <div className="space-y-4">

          {/* Email Sender Settings */}
          <Card className="p-6 space-y-4">
            <h3 className="font-semibold">Email Notifications</h3>
            <p className="text-sm text-muted-foreground">
              Configure your club's outgoing email settings for member communications.
              If left blank, the platform default will be used.
            </p>
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 space-y-2 text-xs">
              <p className="font-medium text-amber-700 dark:text-amber-400">How to set this up</p>
              <div>
                <p className="font-medium text-foreground">Using Gmail / Google Workspace?</p>
                <ol className="list-decimal pl-4 text-muted-foreground space-y-0.5 mt-1">
                  <li>Enable 2-Step Verification on your Google account (required).</li>
                  <li>Visit <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-primary underline">myaccount.google.com/apppasswords</a>.</li>
                  <li>Create an App Password for "Mail" — copy the 16-character password.</li>
                  <li>Use <code className="bg-muted px-1 rounded">smtp.gmail.com</code>, port <code className="bg-muted px-1 rounded">587</code>, your full Gmail address as Username, and the App Password as Password.</li>
                </ol>
              </div>
              <div>
                <p className="font-medium text-foreground">Using another provider (cPanel, Outlook, hosting)?</p>
                <p className="text-muted-foreground mt-1">
                  Ask your IT/email provider for the <strong>outgoing mail (SMTP) server</strong> details:
                  host (e.g. <code className="bg-muted px-1 rounded">mail.yourdomain.co.za</code>),
                  port (usually <code className="bg-muted px-1 rounded">587</code> TLS or <code className="bg-muted px-1 rounded">465</code> SSL),
                  username (typically your full email address) and password.
                </p>
              </div>
              <p className="text-muted-foreground">
                Credentials are stored encrypted in our secrets vault and only used to send emails on your club's behalf. Use the <strong>Send Test Email</strong> button below to verify your settings.
              </p>
            </div>
            <EditLock
              editing={emailLock.editing}
              onEdit={emailLock.edit}
              onCancel={emailLock.cancel}
              onSave={() => handleSave(emailLock.done)}
              saving={updateClub.isPending || updateSecrets.isPending}
              title="email settings"
            >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Sender Name</Label>
                <Input value={form.sender_name} onChange={set("sender_name")} placeholder="e.g. CSIR Squash Club" />
              </div>
              <div className="space-y-1">
                <Label>Sender Email</Label>
                <Input type="email" value={form.sender_email} onChange={set("sender_email")} placeholder="e.g. noreply@csir-squash.co.za" />
              </div>
              <div className="space-y-1">
                <Label>SMTP Host</Label>
                <Input value={form.smtp_host} onChange={set("smtp_host")} placeholder="e.g. smtp.gmail.com" />
              </div>
              <div className="space-y-1">
                <Label>SMTP Port</Label>
                <Input type="number" value={form.smtp_port} onChange={e => setForm(p => ({ ...p, smtp_port: e.target.value }))} placeholder="587" />
              </div>
              <div className="space-y-1">
                <Label>SMTP Username</Label>
                <Input value={form.smtp_user} onChange={set("smtp_user")} placeholder="SMTP username" />
              </div>
              <div className="space-y-1">
                <Label>SMTP Password</Label>
                <Input type="password" value={form.smtp_pass} onChange={set("smtp_pass")} placeholder="SMTP password" />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="email-pace">Pace bulk emails</Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    id="email-pace"
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:w-72"
                    value={form.email_pace}
                    onChange={(e) => setForm(p => ({ ...p, email_pace: e.target.value as "auto" | "none" | "custom" }))}
                  >
                    <option value="auto">Automatic (recommended)</option>
                    <option value="custom">Set a number per hour</option>
                    <option value="none">No limit – send immediately</option>
                  </select>
                  {form.email_pace === "custom" && (
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        className="w-28"
                        aria-label="Emails per hour"
                        value={form.email_pace_per_hour}
                        onChange={(e) => setForm(p => ({ ...p, email_pace_per_hour: e.target.value }))}
                        placeholder="100"
                      />
                      <span className="text-sm text-muted-foreground">emails per hour</span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {form.email_pace === "auto" && "Your mailbox sends up to 20 an hour for Gmail/Google, 30 for Outlook/Microsoft 365 and 100 for other mail servers."}
                  {form.email_pace === "custom" && "Your mailbox sends up to this many emails an hour."}
                  {form.email_pace === "none" && "Every email goes out from your mailbox straight away. Choose this only if your mail provider allows bulk sending."}
                  {form.email_pace !== "none" && " Anything over the limit is still sent at once, from the SquashHub address with your club name and signature."}
                </p>
              </div>
            </div>
            </EditLock>
            <div className="flex flex-col sm:flex-row items-start sm:items-end gap-3">
              <div className="space-y-1 flex-1 w-full sm:w-auto">
                <Label htmlFor="test-email-to">Send Test To</Label>
                <Input
                  id="test-email-to"
                  type="email"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="recipient@example.com"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSendTestEmail}
                disabled={sendingTest || !form.sender_email || !form.smtp_host || !testEmailTo}
                className="shrink-0"
              >
                <Send className="w-4 h-4 mr-2" />
                {sendingTest ? "Sending..." : "Send Test Email"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Sends a test email to verify your SMTP settings work.
            </p>
          </Card>
        </div>
      )}

      {step === "signature" && (
        <div className="space-y-4">

          {/* Email Signature Generator */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-semibold">Email Signature</h3>
                <p className="text-sm text-muted-foreground">
                  Auto-generated from your Club Information (logo, contact person, phone, email, address).
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={generateSignature} disabled={!signatureLock.editing}>Generate / Refresh</Button>
                {form.email_signature_html && <Button variant="ghost" size="sm" onClick={copySignature}>Copy HTML</Button>}
              </div>
            </div>
            <EditLock
              editing={signatureLock.editing}
              onEdit={signatureLock.edit}
              onCancel={signatureLock.cancel}
              onSave={() => handleSave(signatureLock.done)}
              saving={updateClub.isPending || updateSecrets.isPending}
              title="email signature"
            >
            <div className="space-y-1">
              <Label>Disclaimer</Label>
              <textarea
                className="w-full min-h-[72px] rounded-md border bg-background px-3 py-2 text-sm"
                value={form.email_disclaimer}
                onChange={(e) => setForm(p => ({ ...p, email_disclaimer: e.target.value }))}
                placeholder="Confidentiality / legal disclaimer shown at the bottom of the signature"
              />
            </div>
            {form.email_signature_html ? (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Preview</Label>
                <div className="rounded-md border bg-white p-4 overflow-x-auto" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(form.email_signature_html) }} />
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">View HTML source</summary>
                  <pre className="mt-2 p-2 bg-muted rounded text-[11px] overflow-x-auto whitespace-pre-wrap">{form.email_signature_html}</pre>
                </details>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Click <strong>Generate / Refresh</strong> to build a signature from your club info. Make sure your Club Info tab has the logo, contact person, phone, email, and address filled in first.
              </p>
            )}
            </EditLock>
          </Card>
        </div>
      )}

      <SetupStepNav steps={steps} value={step} onChange={setStep} />

    </div>
  );
}
