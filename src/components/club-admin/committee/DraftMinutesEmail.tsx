import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { Mail } from "lucide-react";
import { sendComms } from "@/lib/comms/send";
import { draftMinutesEmail } from "@/lib/meetings/draft-email";

/**
 * Emails the draft AGM minutes (already in Documents) through the Communications engine.
 * A test copy to the sender comes first; members are only emailed on an explicit, confirmed press.
 */
export function DraftMinutesEmail({ clubId, clubName, minutesId, heading }: { clubId: string; clubName: string; minutesId: string; heading: string }) {
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState(false);
  const mail = draftMinutesEmail({ clubName, heading });

  const send = async (toMembers: boolean) => {
    setBusy(true);
    try {
      let audience: Parameters<typeof sendComms>[0]["audience"] = { type: "all" };
      if (!toMembers) {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: me } = await supabase.from("club_members").select("id").eq("club_id", clubId).eq("user_id", user?.id ?? "").limit(1).maybeSingle();
        if (!me?.id) throw new Error("A test copy needs your own member record at this club.");
        audience = { type: "selected", memberIds: [me.id] };
      }
      const r = await sendComms({
        clubId, name: `${mail.subject}${toMembers ? "" : " (test)"}`, channels: ["email"], audience,
        content: { email: { subject: mail.subject, body: mail.body } },
        action: { key: "club_documents", label: "Open the draft minutes" } as any,
        meta: toMembers ? undefined : { purpose: "agm_draft_minutes_test", minutes_id: minutesId },
      });
      if (!toMembers) setTested(true);
      const d = r.dispatched;
      toast({ title: toMembers ? "Draft minutes emailed to members" : "Test copy sent to you", description: d ? `${d.sent} sent${d.failed ? `, ${d.failed} failed` : ""}${d.skipped ? `, ${d.skipped} skipped` : ""}.` : undefined });
    } catch (e: any) { toast({ title: "Could not send", description: e.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => send(false)}><Mail className="w-3.5 h-3.5 mr-1" />Send a test copy to me</Button>
        <Button size="sm" disabled={busy || !tested}
          onClick={() => window.confirm("Email the draft minutes to all active members now?") && send(true)}>Email the draft to members</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">The email tells members the minutes are a draft still to be approved at the next AGM, with a button to the club's Documents. {tested ? "" : "Send yourself the test copy first; the members button then becomes available."}</p>
    </div>
  );
}
