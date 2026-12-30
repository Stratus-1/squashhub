import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSignature, Mail, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type CsirSubmissionRow = {
  id: string;
  form_year: number;
  status: "pending" | "submitted";
  committee_emailed_at: string | null;
  email_error: string | null;
  club_members?: { name: string | null; email: string | null } | null;
};

export function CsirMembershipFormsPanel({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data: rows = [], error } = useQuery({
    queryKey: ["csir-membership-forms", clubId], enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("csir_membership_form_submissions")
        .select("id,club_member_id,form_year,status,submitted_at,committee_emailed_at,email_error,created_at,club_members(name,email)")
        .eq("club_id", clubId).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return (data || []) as CsirSubmissionRow[];
    },
  });
  if (error) return <Card className="p-3 text-xs text-destructive">Could not load CSIR form submissions.</Card>;
  if (!rows.length) return null;

  const download = async (id: string, kind: "membership" | "access") => {
    setBusy(`${id}-${kind}`);
    try {
      const { data, error } = await supabase.functions.invoke("csir-application-forms", { body: { action: "committee-file", submissionId: id, kind } });
      if (error || data?.error || !data?.url) throw new Error(data?.error || "The signed form could not be opened.");
      const a = document.createElement("a"); a.href = data.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.click();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const email = async (id: string) => {
    setBusy(`${id}-email`);
    try {
      const { data, error } = await supabase.functions.invoke("csir-application-forms", { body: { action: "send-committee", submissionId: id } });
      if (error || data?.error) throw new Error(data?.error || "The committee email could not be sent.");
      if (data?.sent) toast.success("Signed forms emailed to the squash committee.");
      else toast.warning(data?.message || "The committee email was not sent.");
      qc.invalidateQueries({ queryKey: ["csir-membership-forms", clubId] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return <Card className="space-y-2 p-3">
    <div className="flex items-center gap-2"><FileSignature className="h-4 w-4 text-primary" /><h3 className="text-[13px] font-semibold">CSIR membership & access-card forms</h3></div>
    <p className="text-[11px] text-muted-foreground">New applicants only. Signed PDFs are private to membership approvers and are emailed to the squash committee, not to the CSIR Sports Club office.</p>
    <div className="space-y-1.5">
      {rows.map((r) => <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-background px-2 py-1.5">
        <span className="min-w-[140px] flex-1 truncate text-xs font-medium">{r.club_members?.name || "Applicant"}</span>
        <Badge variant={r.status === "submitted" ? "default" : "outline"} className="text-[10px]">{r.status === "submitted" ? `Signed ${r.form_year}` : "Awaiting signature"}</Badge>
        {r.committee_emailed_at && <Badge variant="secondary" className="text-[10px]">Committee emailed</Badge>}
        {r.status === "submitted" && <div className="ml-auto flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy !== null} onClick={() => download(r.id, "membership")}><Download className="mr-1 h-3 w-3" />Membership</Button>
          <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy !== null} onClick={() => download(r.id, "access")}><Download className="mr-1 h-3 w-3" />Access card</Button>
          <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy !== null} onClick={() => email(r.id)}>{busy === `${r.id}-email` ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <Mail className="mr-1 h-3 w-3" />}{r.committee_emailed_at ? "Resend" : "Email committee"}</Button>
        </div>}
        {r.email_error && <p className="basis-full text-[11px] text-destructive">{r.email_error}</p>}
      </div>)}
    </div>
  </Card>;
}
