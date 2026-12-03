import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { resolveSuspensionNotice, suspensionNoticeOpening, SUSPENSION_NOTICE_MAX } from "@/lib/member-suspension-notice";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { useClubConstitution } from "@/hooks/use-constitution-summary";
import { clausesForTopic, ruleFromClauses } from "@/lib/constitution-summary";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";

export type MemberStanding = "active" | "suspended" | "resigned";

interface Props {
  memberId: string;
  memberName: string;
  hasEmail: boolean;
  clubId?: string;
  target: MemberStanding;
  onClose: () => void;
  onDone: () => void;
}

const TITLES: Record<MemberStanding, string> = {
  suspended: "Suspend member",
  resigned: "Mark member as resigned",
  active: "Reinstate member",
};

export function MemberStandingDialog({ memberId, memberName, hasEmail, clubId, target, onClose, onDone }: Props) {
  const [rule, setRule] = useState("");
  const [reason, setReason] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  // Letter wording: starts from the club's saved default and can be changed for this member.
  const [message, setMessage] = useState<string | null>(null);
  const { data: clubNotice } = useQuery({
    queryKey: ["club-suspension-notice", clubId ?? null],
    enabled: !!clubId && target === "suspended",
    queryFn: async () => {
      const { data } = await supabase.from("clubs").select("name, suspension_rules").eq("id", clubId!).maybeSingle();
      return { name: (data as any)?.name as string | undefined, wording: (data as any)?.suspension_rules?.manual_notice_message as string | undefined };
    },
  });
  const defaultMessage = resolveSuspensionNotice(null, clubNotice?.wording);
  useEffect(() => { setMessage((m) => m ?? (clubNotice ? defaultMessage : m)); }, [clubNotice, defaultMessage]);
  const letterBody = message ?? defaultMessage;
  // Suspending, resigning or reinstating needs "Suspend or resign members".
  const canChangeStatus = useHasPermission("members.status");
  const isSuspend = target === "suspended";
  // Suspension clauses listed from the constitution under Documents; the ticked ones replace the typed rule.
  const { data: constitution, isLoading: constitutionLoading } = useClubConstitution(clubId, isSuspend);
  const suspensionClauses = clausesForTopic(constitution?.current?.summary, "suspension");
  const [ticked, setTicked] = useState<string[]>([]);
  const tickedRule = ruleFromClauses(suspensionClauses.filter((c) => ticked.includes(c.id)));
  const effectiveRule = tickedRule || rule.trim();
  const tomorrow = new Date(Date.now() + 86400000);
  const minDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

  const submit = async () => {
    if (isSuspend && !reason.trim()) { toast.error("Please give a reason for the suspension"); return; }
    if (isSuspend && until && until < minDate) { toast.error("The end date must be in the future"); return; }
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("set-member-standing", {
      body: { member_id: memberId, status: target, rule: effectiveRule || null, reason: reason.trim() || null, until: isSuspend && until ? until : null, send_email: isSuspend && sendEmail && hasEmail, message: isSuspend && sendEmail && hasEmail ? letterBody.trim() || null : null },
    });
    setBusy(false);
    if (error || (data as any)?.error) {
      toast.error((data as any)?.error || error?.message || "Could not update member");
      return;
    }
    const email = (data as any)?.email;
    const emailNote = !isSuspend ? "" : email === "sent" ? " — suspension letter emailed" : email === "no_email" ? " — no email address on file, letter not sent" : email === "failed" || email === "suppressed" ? " — the letter could not be emailed" : "";
    toast.success(`${memberName}: ${target === "active" ? "reinstated" : target}${emailNote}`);
    onDone();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{TITLES[target]}: {memberName}</DialogTitle>
          <DialogDescription>
            {isSuspend
              ? "The member can still sign in, but cannot book courts or open the door until reinstated."
              : target === "resigned"
                ? "Resigned members can no longer book courts or open the door."
                : "Restores normal bookings and door access."}
          </DialogDescription>
        </DialogHeader>
        {target !== "active" && (
          <div className="space-y-3">
            {isSuspend && suspensionClauses.length > 0 && (
              <div className="space-y-1" data-testid="suspension-clauses">
                <Label className="text-xs">Constitution clauses that apply (tick to cite them in the letter)</Label>
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-2">
                  {suspensionClauses.map((c) => (
                    <li key={c.id}>
                      <label className="flex items-start gap-2 text-[11px] leading-snug">
                        <Checkbox className="mt-0.5" checked={ticked.includes(c.id)}
                          onCheckedChange={(v) => setTicked((t) => (v ? [...t, c.id] : t.filter((x) => x !== c.id)))} />
                        <span>
                          {c.ref ? <span className="font-medium">{c.ref} </span> : <span className="italic text-muted-foreground">(no clause number) </span>}
                          <span className="text-muted-foreground">{c.text}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {isSuspend && !constitutionLoading && suspensionClauses.length === 0 && (
              <p data-testid="suspension-clauses-hint" className="rounded-md border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
                {constitution?.latest
                  ? "No suspension clauses are listed from your constitution yet. Open Club Admin → Rules & Documents → Constitution summary to read it or add them."
                  : "Upload your constitution under Documents so the suspension clauses can be listed here."}
              </p>
            )}
            {isSuspend && (
              <div className="space-y-1">
                <Label className="text-xs">{suspensionClauses.length > 0 ? "Or type the rule yourself" : "Club rule / constitution clause"}</Label>
                <Input value={tickedRule || rule} disabled={!!tickedRule} onChange={(e) => setRule(e.target.value)} placeholder="e.g. Rule 7.3" maxLength={200} />
              </div>
            )}
            {isSuspend && (
              <div className="space-y-1">
                <Label htmlFor="suspension-until" className="text-xs">Suspended until (optional)</Label>
                <Input id="suspension-until" type="date" value={until} min={minDate} onChange={(e) => setUntil(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">
                  {until ? "Membership is reinstated automatically on this date." : "Leave empty — the suspension stays active until the issue is resolved and an admin reinstates the member."}
                </p>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="standing-reason" className="text-xs">Reason{isSuspend ? " (included in the letter)" : " (optional)"}</Label>
              <Textarea id="standing-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000}
                placeholder={isSuspend ? "e.g. Brought visitors onto the courts without declaring or paying the visitor fee." : ""} />
            </div>
            {isSuspend && (
              <label className="flex items-center gap-2 text-xs">
                <Checkbox checked={sendEmail && hasEmail} disabled={!hasEmail} onCheckedChange={(v) => setSendEmail(!!v)} />
                {hasEmail ? "Email the suspension letter to the member" : "No email address on file — letter can't be emailed"}
              </label>
            )}
            {isSuspend && sendEmail && hasEmail && (
              <div className="space-y-1" data-testid="suspension-letter">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Letter wording (you can change it for this member)</Label>
                  <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => setMessage(defaultMessage)}>
                    Use club default
                  </Button>
                </div>
                <Textarea value={letterBody} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={SUSPENSION_NOTICE_MAX} />
                <div className="rounded-md border bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground" data-testid="suspension-letter-preview">
                  <p className="mb-1 font-medium text-foreground">What {memberName} will receive</p>
                  <p>Dear {memberName},</p>
                  <p>{suspensionNoticeOpening({ clubName: clubNotice?.name || "the club", rule: effectiveRule, untilText: until ? new Date(until + "T12:00:00").toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" }) : null })}</p>
                  <p><span className="font-medium text-foreground">Reason:</span> {reason.trim() || "(the reason you type above)"}</p>
                  <p className="whitespace-pre-line">{letterBody}</p>
                </div>
              </div>
            )}
          </div>
        )}
        {!canChangeStatus && (
          <p role="alert" data-testid="standing-permission-note" className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            You need the 'Suspend or resign members' permission to do this. Ask your Chairman to add it, or to make this change for you.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !canChangeStatus} title={canChangeStatus ? undefined : "Needs the 'Suspend or resign members' permission"} variant={isSuspend ? "destructive" : "default"}>
            {busy ? "Saving…" : isSuspend && sendEmail && hasEmail ? "Suspend and send letter" : TITLES[target]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
