import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LadderTab } from "@/components/club-admin/LadderTab";
import { RatingLadderSettingsCard } from "@/components/club-admin/RatingLadderSettingsCard";
import { RatingListCard } from "@/components/club-admin/RatingListCard";
import { RatingSeedPreviewCard } from "@/components/club-admin/RatingSeedPreviewCard";
import { RatingProposalCard } from "@/components/club-admin/RatingProposalCard";
import { RankingStepsCard } from "@/components/club-admin/RankingStepsCard";

const VIEWS = ["settings", "ladder", "ratings", "activate"] as const;
type View = (typeof VIEWS)[number];

/** One Club Rankings area: steps, ladder, ratings and activation preview. The rating formula is fixed and only noted. */
export function ClubRankingsTab({ clubId }: { clubId: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get("view") as View | null;
  const view: View = wanted && VIEWS.includes(wanted) ? wanted : "ladder";
  const setView = (next: string) =>
    setSearchParams((current) => {
      const p = new URLSearchParams(current);
      p.set("tab", "ladder");
      if (next === "ladder") p.delete("view"); else p.set("view", next);
      return p;
    }, { replace: true });

  return (
    <>
    <RankingStepsCard clubId={clubId} onOpen={setView} />
    <Tabs value={view} onValueChange={setView} className="w-full">
      <TabsList className="mb-3 flex-wrap h-auto">
        <TabsTrigger value="settings">Ladder &amp; Rating Settings</TabsTrigger>
        <TabsTrigger value="ladder">Ladder</TabsTrigger>
        <TabsTrigger value="ratings">Ratings</TabsTrigger>
        <TabsTrigger value="activate">Seed &amp; activate</TabsTrigger>
      </TabsList>
      <TabsContent value="settings" className="space-y-4"><LadderTab clubId={clubId} settingsOnly /><details className="border-t pt-2"><summary className="cursor-pointer text-xs font-medium">Rating options</summary><div className="pt-2"><RatingLadderSettingsCard clubId={clubId} showRatings={false} /></div></details></TabsContent>
      <TabsContent value="ladder"><LadderTab clubId={clubId} showSettings={false} /></TabsContent>
      <TabsContent value="ratings" className="space-y-4"><RatingProposalCard clubId={clubId} pendingOnly /><RatingListCard clubId={clubId} /></TabsContent>
      <TabsContent value="activate" className="space-y-4"><RatingProposalCard clubId={clubId} /><RatingSeedPreviewCard clubId={clubId} /></TabsContent>
    </Tabs>
    </>
  );
}
