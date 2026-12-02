import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LadderTab } from "@/components/club-admin/LadderTab";
import { RankingPointsTab } from "@/components/club-admin/RankingPointsTab";
import { RatingSeedPreviewCard } from "@/components/club-admin/RatingSeedPreviewCard";
import { RatingProposalCard } from "@/components/club-admin/RatingProposalCard";
import { RatingModelSandbox } from "@/components/club-admin/RatingModelSandbox";

const VIEWS = ["ladder", "ratings", "activate", "model"] as const;
type View = (typeof VIEWS)[number];

/** One Club Rankings area: the ladder, the ratings, activation preview and the draft rating model. */
export function ClubRankingsTab({ clubId }: { clubId: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get("view") as View | null;
  const view: View = wanted && VIEWS.includes(wanted) ? wanted : "ladder";
  const setView = (next: string) =>
    setSearchParams((current) => {
      const p = new URLSearchParams(current);
      if (next === "ladder") p.delete("view"); else p.set("view", next);
      return p;
    }, { replace: true });

  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <TabsList className="mb-3 flex-wrap h-auto">
        <TabsTrigger value="ladder">Ladder</TabsTrigger>
        <TabsTrigger value="ratings">Ratings</TabsTrigger>
        <TabsTrigger value="activate">Seed &amp; activate</TabsTrigger>
        <TabsTrigger value="model">Rating model (draft)</TabsTrigger>
      </TabsList>
      <TabsContent value="ladder"><LadderTab clubId={clubId} /></TabsContent>
      <TabsContent value="ratings" className="space-y-4"><RatingProposalCard clubId={clubId} pendingOnly /><RankingPointsTab clubId={clubId} /></TabsContent>
      <TabsContent value="activate" className="space-y-4"><RatingProposalCard clubId={clubId} /><RatingSeedPreviewCard clubId={clubId} /></TabsContent>
      <TabsContent value="model"><RatingModelSandbox /></TabsContent>
    </Tabs>
  );
}
