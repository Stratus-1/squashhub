import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApprovalsTab } from "@/components/club-admin/approvals/ApprovalsTab";
import { CommitteeMeetingsPanel } from "./CommitteeMeetingsPanel";
import { AgmAssistancePanel } from "./AgmAssistancePanel";

export type MeetingContext = { can_manage: boolean; can_edit_minutes?: boolean; can_sign: boolean; has_chairman: boolean; my_name: string | null };
const VIEWS = ["meetings", "agm", "approvals"] as const;
type View = (typeof VIEWS)[number];

/** Committee Assistance: committee meetings, AGM meeting and minutes, and committee approvals. */
export function CommitteeAssistanceTab({ clubId, clubName }: { clubId: string; clubName: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get("view") as View | null;
  // Older links (and approval emails) carry no view and must keep opening the approvals.
  const view: View = wanted && VIEWS.includes(wanted) ? wanted : "approvals";
  const setView = (next: string) =>
    setSearchParams((current) => {
      const p = new URLSearchParams(current);
      // The menu opens this area without changing the address, so name the area with the view.
      p.set("tab", "approvals");
      if (next === "approvals") p.delete("view"); else p.set("view", next);
      return p;
    }, { replace: true });

  const { data: ctx } = useQuery({
    queryKey: ["meeting-context", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("meeting_context", { p_club: clubId });
      if (error) throw error;
      return data as MeetingContext;
    },
  });
  const context: MeetingContext = ctx ?? { can_manage: false, can_sign: false, has_chairman: true, my_name: null };

  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <div className="overflow-x-auto -mx-1 px-1">
        <TabsList className="mb-3 w-max min-w-full justify-start">
          <TabsTrigger value="meetings">Committee meetings</TabsTrigger>
          <TabsTrigger value="agm">AGM</TabsTrigger>
          <TabsTrigger value="approvals">Committee approvals</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="meetings" className="mt-0"><CommitteeMeetingsPanel clubId={clubId} clubName={clubName} ctx={context} /></TabsContent>
      <TabsContent value="agm" className="mt-0"><AgmAssistancePanel clubId={clubId} clubName={clubName} ctx={context} /></TabsContent>
      <TabsContent value="approvals" className="mt-0"><ApprovalsTab clubId={clubId} /></TabsContent>
    </Tabs>
  );
}
