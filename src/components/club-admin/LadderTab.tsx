import { useCallback, useEffect, useMemo, useState } from "react";
import { useClubMembers } from "@/hooks/use-club";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { useSearchParams } from "react-router-dom";
import { shouldPromptRatingRedo } from "@/lib/ladder/active-ladder";
import { Input } from "@/components/ui/input";
import { GripVertical, Loader2, Save, X, Users, Search, ArrowRightLeft, Trophy, UserMinus } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { rpcExt } from "@/lib/supabase-ext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { LadderConfigCard } from "@/components/club-admin/LadderConfigCard";
import { LadderPendingMovesCard } from "@/components/club-admin/LadderPendingMovesCard";
import { LadderUnrankedCard } from "@/components/club-admin/LadderUnrankedCard";
import { SportyHqRatingBadge } from "@/components/SportyHqRatingBadge";
import { useSportyHqRatings, type SportyHqRating } from "@/hooks/use-sportyhq-ratings";
import { useAssociationNumbers } from "@/hooks/use-association-numbers";
import { useLeagueStrength } from "@/hooks/use-league-strength";
import { refineOrderFromLeagueStats, describeStrength, reconcilePendingOrder, type LeagueStrength } from "@/lib/ladder/league-strength";
import { useCrossGenderLeagueSetting, useCrossGenderPlayers } from "@/hooks/use-cross-gender-league";
import {
  crossGenderStrengthKey,
  describeCrossGender,
  type CrossGenderQualification,
} from "@/lib/leagues/cross-gender";
import { Sparkles } from "lucide-react";
import { compareLadderPositions } from "@/lib/ladder/ladder-order";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { useLadderActivity, useUnrankLadderPlayer, useClubRatings } from "@/hooks/use-ladder-activity";
import { isOffAdminLadder } from "@/lib/ladder/active-ladder";
import { clubRatingDisplay, type ClubRatingDisplay } from "@/lib/ladder/club-rating-display";
import { ClubRatingBadge } from "@/components/ladder/ClubRatingBadge";


interface LadderMember {
  id: string;
  name: string;
  avatar_url: string | null;
  gender: string | null;
  club_id?: string;
  ladder_position: number | null;
  cross_gender_ladder_position: number | null;
  plays_league: boolean;
  enable_league_association_id: string | null;
}

function getInitials(name: string) {
  return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
}

interface LeagueOption {
  id: string;
  name: string;
  abbreviation: string | null;
  fee_annual: number;
}

function DraggablePlayerRow({
  player,
  index,
  total,
  onMoveTo,
  leagues,
  currentAffiliations,
  sportyHqRating,
  associationNumbers = [],
  strengthSummary,
  crossGenderNote,
  onAllocated,
  clubRating,
}: {
  clubRating?: ClubRatingDisplay | null;
  strengthSummary?: string;
  crossGenderNote?: string;
  player: LadderMember;
  index: number;
  total: number;
  onMoveTo: (playerId: string, targetIndex: number) => void;
  leagues: LeagueOption[];
  currentAffiliations: Set<string>;
  sportyHqRating?: SportyHqRating;
  associationNumbers?: string[];
  onAllocated: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: player.id });
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [posInput, setPosInput] = useState(String(index + 1));
  const [leaguePopoverOpen, setLeaguePopoverOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allocating, setAllocating] = useState(false);
  const [confirmUnrank, setConfirmUnrank] = useState(false);
  const unrank = useUnrankLadderPlayer(player.club_id);

  useEffect(() => {
    setPosInput(String(index + 1));
  }, [index]);

  useEffect(() => {
    if (leaguePopoverOpen) setSelected(new Set(currentAffiliations));
  }, [leaguePopoverOpen, currentAffiliations]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  const handleApply = () => {
    const n = parseInt(posInput, 10);
    if (!Number.isFinite(n) || n < 1 || n > total) {
      toast.error(`Position must be between 1 and ${total}`);
      return;
    }
    onMoveTo(player.id, n - 1);
    setPopoverOpen(false);
  };

  const toggleLeague = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAllocate = async () => {
    const newOnes = Array.from(selected).filter((id) => !currentAffiliations.has(id));
    const removed = Array.from(currentAffiliations).filter((id) => !selected.has(id));
    if (newOnes.length === 0 && removed.length === 0) {
      toast.info("No changes");
      return;
    }
    setAllocating(true);
    try {
      // Pause unticked affiliations (number is kept on file, never deleted).
      if (removed.length > 0) {
        const { error: deactErr } = await (supabase as any)
          .from("member_association_affiliations")
          .update({ active: false })
          .eq("club_member_id", player.id)
          .in("association_id", removed);
        if (deactErr) throw deactErr;

        // If the home-club's enable_league_association_id pointed at one we removed,
        // clear/repoint it so plays_league flag stays consistent.
        const stillTicked = Array.from(selected);
        const newEnabled = stillTicked.length > 0 ? stillTicked[0] : null;
        await (supabase as any)
          .from("club_members")
          .update({
            enable_league_association_id: newEnabled,
            plays_league: stillTicked.length > 0,
          })
          .eq("id", player.id);
      }

      let summary = "";
      if (newOnes.length > 0) {
        const { data, error } = await supabase.functions.invoke("admin-allocate-member-leagues", {
          body: { memberId: player.id, leagueAssociationIds: newOnes },
        });
        if (error) {
          // Show the server's own reason instead of a generic function error.
          const detail = await (error as any)?.context?.json?.().catch(() => null);
          throw new Error(detail?.error || error.message);
        }
        if ((data as any)?.error) throw new Error((data as any).error);
        const allocs = ((data as any)?.allocations || []) as Array<{ league: string; associationNumber: string | null; fee: number }>;
        summary = allocs
          .map((a) => `${a.league}${a.associationNumber ? ` #${a.associationNumber}` : ""}${a.fee ? ` · R${a.fee}` : ""}`)
          .join(", ");
      }

      const removedLabels = leagues
        .filter((l) => removed.includes(l.id))
        .map((l) => l.abbreviation || l.name)
        .join(", ");
      const parts: string[] = [];
      if (summary) parts.push(`allocated ${summary}`);
      if (removedLabels) parts.push(`paused ${removedLabels}`);
      toast.success(`${player.name}: ${parts.join("; ") || "done"}`);
      setLeaguePopoverOpen(false);
      onAllocated();
    } catch (e: any) {
      toast.error(e.message || "Failed to update leagues");
    } finally {
      setAllocating(false);
    }
  };

  return (
    <div ref={setNodeRef} style={style}>
      <Card
        className={cn(
          "p-2 flex flex-wrap items-center gap-2 transition-colors sm:flex-nowrap",
          isDragging && "shadow-lg ring-2 ring-primary/30 bg-muted"
        )}
      >
        <div
          className="shrink-0 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-4 h-4" />
        </div>

        <div className="w-6 h-6 rounded-full flex items-center justify-center font-heading font-bold text-[10px] shrink-0 bg-secondary text-muted-foreground">
          {index + 1}
        </div>

        <PlayerAvatar initials={getInitials(player.name)} size="sm" avatarUrl={player.avatar_url} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <p className="text-xs font-semibold truncate">{player.name}</p>
            <SportyHqRatingBadge rating={sportyHqRating} />
            <ClubRatingBadge value={clubRating} />
            {associationNumbers.map((num) => (
              <span
                key={num}
                title="Association / NSA number"
                className="text-[9px] font-mono font-semibold px-1.5 py-0 rounded-full border border-border bg-muted text-muted-foreground shrink-0 leading-tight"
              >
                {num}
              </span>
            ))}
            {!player.gender && (
              <span
                title="No gender saved — this member is shown on the men's ladder until it is set"
                className="text-[9px] font-semibold px-1.5 py-0 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-600 shrink-0 leading-tight"
              >
                No gender
              </span>
            )}
            {crossGenderNote && (
              <span
                title={crossGenderNote}
                className="text-[9px] font-semibold px-1.5 py-0 rounded-full border border-primary/40 bg-primary/10 text-primary shrink-0 leading-tight"
              >
                ♀ men's league
              </span>
            )}
          </div>
          {currentAffiliations.size > 0 && (
            <p className="text-[10px] text-muted-foreground truncate">
              {leagues
                .filter((l) => currentAffiliations.has(l.id))
                .map((l) => l.abbreviation || l.name)
                .join(" · ")}
            </p>
          )}
          {crossGenderNote && (
            <p className="text-[10px] text-muted-foreground truncate">{crossGenderNote}</p>
          )}
          {strengthSummary && (
            <p className="text-[10px] text-muted-foreground truncate">{strengthSummary}</p>
          )}
        </div>

        <div className="flex w-full items-center justify-end gap-1 sm:w-auto sm:gap-2">
        {leagues.length > 0 && (
          <Popover open={leaguePopoverOpen} onOpenChange={setLeaguePopoverOpen}>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost" className="h-7 px-2 gap-1 text-[11px]">
                <Trophy className="w-3 h-3" />
                Leagues
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-3 space-y-2">
              <p className="text-xs font-semibold">Manage league participation</p>
              <p className="text-[10px] text-muted-foreground">
                Tick to allocate a league number and bill the affiliation fee. Untick to pause —
                the number stays on file and reactivates when re-ticked.
              </p>
              <div className="space-y-1.5 pt-1">
                {leagues.map((l) => {
                  const already = currentAffiliations.has(l.id);
                  return (
                    <label
                      key={l.id}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs cursor-pointer hover:bg-muted",
                        already && "bg-muted/40"
                      )}
                    >
                      <Checkbox
                        checked={selected.has(l.id)}
                        onCheckedChange={() => toggleLeague(l.id)}
                      />
                      <span className="flex-1 font-medium">
                        {l.name}
                        {l.abbreviation ? ` (${l.abbreviation})` : ""}
                      </span>
                      <span className="text-muted-foreground">
                        {already ? "Active" : l.fee_annual > 0 ? `R${l.fee_annual}` : "Free"}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="flex gap-2 pt-1">
                <Button size="sm" onClick={handleAllocate} disabled={allocating} className="flex-1 h-8 text-xs gap-1">
                  {allocating ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                  Apply
                </Button>
                <Button size="sm" variant="outline" onClick={() => setLeaguePopoverOpen(false)} className="h-8 text-xs">
                  Cancel
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        )}

        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="ghost" className="h-7 px-2 gap-1 text-[11px]">
              <ArrowRightLeft className="w-3 h-3" />
              Move
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 p-3 space-y-2">
            <p className="text-xs font-semibold">Move to position</p>
            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                max={total}
                value={posInput}
                onChange={(e) => setPosInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleApply(); }}
                className="h-8 text-xs"
                autoFocus
              />
              <Button size="sm" onClick={handleApply} className="h-8 text-xs">Apply</Button>
            </div>
            <p className="text-[10px] text-muted-foreground">1 – {total}. Remember to Save.</p>
          </PopoverContent>
        </Popover>

        {player.club_id && (
          <Button size="sm" variant="ghost" className="h-7 px-2 gap-1 text-[11px]" disabled={unrank.isPending} onClick={() => setConfirmUnrank(true)}>
            <UserMinus className="w-3 h-3" />
            Unrank
          </Button>
        )}
        </div>
      </Card>
      <AlertDialog open={confirmUnrank} onOpenChange={setConfirmUnrank}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unrank {player.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {player.name} comes off the ladder with 0 points and the players below move up one place. They stay unranked until an admin ranks them again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => unrank.mutate({ memberId: player.id })}>Unrank player</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


function isLadiesGender(gender: string | null | undefined) {
  const g = (gender || "").toLowerCase();
  return g === "female" || g === "ladies" || g === "f";
}

interface GenderLadderProps {
  clubRatingFor: (memberId: string) => ClubRatingDisplay | null;
  title: string;
  players: LadderMember[];
  order: LadderMember[] | null;
  setOrder: (o: LadderMember[] | null) => void;
  genderFilter: string;
  saving: boolean;
  onSave: (ordered: LadderMember[], genderFilter: string) => void;
  searchQuery: string;
  leagues: LeagueOption[];
  affiliationsByMember: Map<string, Set<string>>;
  sportyHqRatings?: Map<string, SportyHqRating>;
  associationNumbers?: Map<string, string[]>;
  leagueStrength?: Map<string, LeagueStrength | null>;
  crossGender?: Map<string, CrossGenderQualification>;
  onAllocated: () => void;
}

function GenderLadder({ title, players, order, setOrder, genderFilter, saving, onSave, searchQuery, leagues, affiliationsByMember, sportyHqRatings, associationNumbers, leagueStrength, crossGender, onAllocated, clubRatingFor }: GenderLadderProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } })
  );

  const list = order ?? players;
  const hasChanges = order !== null;

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = list.findIndex((p) => p.id === active.id);
      const newIndex = list.findIndex((p) => p.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      setOrder(arrayMove(list, oldIndex, newIndex));
    },
    [list, setOrder]
  );

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-heading font-bold text-foreground uppercase tracking-wide">
        {title}
        <span className="text-muted-foreground font-normal ml-1.5">({list.length})</span>
      </h3>

      {hasChanges && (
        <div className="flex items-center gap-2 p-2 rounded-lg bg-primary/5 border border-primary/20">
          <p className="text-xs text-muted-foreground flex-1">Unsaved changes</p>
          <Button size="sm" onClick={() => onSave(order!, genderFilter)} disabled={saving} className="gap-1 h-7 text-xs">
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            Save
          </Button>
          <Button size="sm" variant="outline" onClick={() => setOrder(null)} className="gap-1 h-7 text-xs">
            <X className="w-3 h-3" />
            Cancel
          </Button>
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={list.map((p) => p.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-1.5">
            {list.map((player, index) => {
              const q = searchQuery.trim().toLowerCase();
              if (q && !player.name.toLowerCase().includes(q)) return null;
              // Source of truth = member_association_affiliations only.
              // The legacy enable_league_association_id column is set by the
              // onboarding wizard's "interest" toggle and does NOT mean the
              // member is actually affiliated — using it caused the ladder to
              // show NIL/LS badges on members who were never allocated.
              const currentAffiliations = new Set(affiliationsByMember.get(player.id) ?? []);
              return (
                <DraggablePlayerRow
                  key={player.id}
                  player={player}
                  index={index}
                  total={list.length}
                  leagues={leagues}
                  currentAffiliations={currentAffiliations}
                  sportyHqRating={sportyHqRatings?.get(player.id)}
                  clubRating={clubRatingFor(player.id)}
                  associationNumbers={associationNumbers?.get(player.id)}
                  strengthSummary={
                    leagueStrength?.get(player.id)
                      ? describeStrength(leagueStrength.get(player.id)!)
                      : undefined
                  }
                  crossGenderNote={
                    genderFilter === "male" && isLadiesGender(player.gender) && crossGender?.get(player.id)
                      ? describeCrossGender(crossGender.get(player.id)!)
                      : undefined
                  }
                  onAllocated={onAllocated}
                  onMoveTo={(playerId, targetIndex) => {
                    const fromIdx = list.findIndex((p) => p.id === playerId);
                    if (fromIdx === -1 || fromIdx === targetIndex) return;
                    setOrder(arrayMove(list, fromIdx, targetIndex));
                  }}
                />
              );
            })}
            {list.length === 0 && (
              <p className="text-xs text-muted-foreground py-4 text-center">No members found</p>
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}


export function LadderTab({ clubId, showSettings = true, settingsOnly = false }: { clubId: string; showSettings?: boolean; settingsOnly?: boolean }) {
  const [, setSearchParams] = useSearchParams();
  const [ratingReview, setRatingReview] = useState<{ clubId: string; mixed: boolean } | null>(null);
  const [savingMixed, setSavingMixed] = useState(false);
  const { data: members = [], isLoading, error } = useClubMembers(clubId);
  const { data: ladderConfig } = useLadderConfig(clubId);
  const { data: clubRatings } = useClubRatings(clubId, !!ladderConfig?.rating_enabled);
  const clubRatingFor = (memberId: string) => clubRatingDisplay(ladderConfig, clubRatings?.get(memberId));
  const { data: activity } = useLadderActivity(clubId, !!ladderConfig?.active_only);
  const memberIdList = useMemo(() => (members as { id: string }[]).map((m) => m.id), [members]);
  const { data: sportyHqRatings } = useSportyHqRatings(memberIdList);
  const { data: associationNumbers } = useAssociationNumbers(memberIdList);
  const { data: strengthSets, isFetching: strengthLoading } = useLeagueStrength(clubId, associationNumbers, members as any);
  const leagueStrength = strengthSets?.all;
  const { data: crossGenderOn = false } = useCrossGenderLeagueSetting(clubId);
  const { data: crossGenderPlayers } = useCrossGenderPlayers(clubId, associationNumbers, crossGenderOn);
  const queryClient = useQueryClient();
  const [menOrder, setMenOrder] = useState<LadderMember[] | null>(null);
  const [ladiesOrder, setLadiesOrder] = useState<LadderMember[] | null>(null);
  const [mixedOrder, setMixedOrder] = useState<LadderMember[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [saving, setSaving] = useState(false);

  // Load mixed_ladder_enabled flag + challenge_levels_up
  const { data: clubFlags } = useQuery({
    queryKey: ["club-ladder-flags", clubId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clubs")
        .select("mixed_ladder_enabled, challenge_levels_up, cross_gender_league_play_allowed")
        .eq("id", clubId)
        .maybeSingle();
      if (error) throw error;
      return data as {
        mixed_ladder_enabled: boolean;
        challenge_levels_up: number | null;
        cross_gender_league_play_allowed: boolean | null;
      } | null;
    },
    enabled: !!clubId,
  });
  const mixedEnabled = !!clubFlags?.mixed_ladder_enabled;
  // Challenge rules now live in ladder_configs (see LadderConfigCard).


  // Load club's league associations (LS, NIL, ...)
  const { data: leagues = [] } = useQuery({
    queryKey: ["club-league-associations", clubId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("league_associations")
        .select("id, name, abbreviation, fee_annual, active")
        .eq("club_id", clubId)
        .eq("active", true);
      if (error) throw error;
      return ((data || []) as any[]).map((l) => ({
        id: l.id as string,
        name: l.name as string,
        abbreviation: (l.abbreviation as string) || null,
        fee_annual: Number(l.fee_annual || 0),
      })) as LeagueOption[];
    },
    enabled: !!clubId,
  });

  // Load existing affiliations for this club's members
  const memberIds = useMemo(() => members.map((m: any) => m.id), [members]);
  const { data: affiliations = [], refetch: refetchAffiliations } = useQuery({
    queryKey: ["club-member-affiliations", clubId, memberIds.length],
    queryFn: async () => {
      if (memberIds.length === 0) return [];
      const { data, error } = await supabase
        .from("member_association_affiliations")
        .select("club_member_id, association_id, active")
        .in("club_member_id", memberIds)
        .eq("active", true);
      if (error) throw error;
      return (data || []) as Array<{ club_member_id: string; association_id: string; active: boolean }>;
    },
    enabled: !!clubId && memberIds.length > 0,
  });

  const affiliationsByMember = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of affiliations) {
      if (!map.has(a.club_member_id)) map.set(a.club_member_id, new Set());
      map.get(a.club_member_id)!.add(a.association_id);
    }
    return map;
  }, [affiliations]);

  const handleAllocated = useCallback(() => {
    refetchAffiliations();
    queryClient.invalidateQueries({ queryKey: ["club-members"] });
  }, [refetchAffiliations, queryClient]);


  const toggleMixed = async (next: boolean) => {
    if (savingMixed || !clubFlags || next === mixedEnabled) return;
    setSavingMixed(true);
    try {
      const { data: savedClub, error: err } = await supabase
        .from("clubs")
        .update({ mixed_ladder_enabled: next } as any)
        .eq("id", clubId)
        .select("id, mixed_ladder_enabled")
        .single();
      if (err) throw err;
      if (!savedClub || savedClub.mixed_ladder_enabled !== next) throw new Error("Ladder grouping was not saved");
    queryClient.invalidateQueries({ queryKey: ["club-ladder-flags", clubId] });
    queryClient.invalidateQueries({ queryKey: ["club-by-subdomain"] });
    queryClient.invalidateQueries({ queryKey: ["my-club"] });
    setMenOrder(null);
    setLadiesOrder(null);
    setMixedOrder(null);
    toast.success(next ? "Mixed ladder enabled" : "Separate ladders enabled");
      if (shouldPromptRatingRedo(mixedEnabled, next, true)) {
        setRatingReview({ clubId, mixed: next });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change ladder grouping");
    } finally {
      setSavingMixed(false);
    }
  };

  const toggleCrossGender = async (next: boolean) => {
    const { error: err } = await supabase
      .from("clubs")
      .update({ cross_gender_league_play_allowed: next } as any)
      .eq("id", clubId);
    if (err) {
      toast.error(err.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["club-ladder-flags", clubId] });
    queryClient.invalidateQueries({ queryKey: ["cross-gender-setting"] });
    setMenOrder(null);
    toast.success(
      next
        ? "Ladies with men's league history will be offered in men's teams and listed on the men's ladder"
        : "Ladies play in the ladies' league only"
    );
  };

  const allMembers = useMemo(
    () =>
      members
        // Visitors are never part of the club ladder.
        .filter((m: any) => m.role !== "visitor")
        .filter((m: any) => m.status !== "resigned" && !isOffAdminLadder(!!ladderConfig?.active_only, m.ladder_position ?? null, m.ladder_admin_status, activity?.get(m.id)?.results ?? 0))
        .map((m: any) => ({
          id: m.id,
          club_id: m.club_id,
          name: m.name || m.profiles?.name || m.email || "Unknown",
          avatar_url: m.profiles?.avatar_url || null,
          gender: m.gender || null,
          ladder_position: m.ladder_position ?? null,
          cross_gender_ladder_position: m.cross_gender_ladder_position ?? null,
          plays_league: !!m.plays_league,
          enable_league_association_id: m.enable_league_association_id || null,
        })),
    [members, ladderConfig?.active_only, activity]
  );

  const sortByLadder = (a: LadderMember, b: LadderMember) =>
    compareLadderPositions(a.ladder_position, b.ladder_position, a.name, b.name);

  /** Ladies who may also appear on the men's ladder (feature on + recent men's history). */
  const crossListedLadies = useMemo(() => {
    if (!crossGenderOn || !crossGenderPlayers || crossGenderPlayers.size === 0) return [];
    return allMembers
      .filter((m) => isLadiesGender(m.gender) && crossGenderPlayers.has(m.id))
      .sort((a, b) => {
        const ap = a.cross_gender_ladder_position;
        const bp = b.cross_gender_ladder_position;
        if (ap != null && bp != null) return ap - bp;
        if (ap != null) return -1;
        if (bp != null) return 1;
        return (
          crossGenderStrengthKey(crossGenderPlayers.get(a.id)!) -
          crossGenderStrengthKey(crossGenderPlayers.get(b.id)!)
        );
      });
  }, [allMembers, crossGenderOn, crossGenderPlayers]);

  const menMembers = useMemo(() => {
    const men = allMembers.filter((m) => !isLadiesGender(m.gender)).sort(sortByLadder);
    if (crossListedLadies.length === 0) return men;
    // Place a cross-listed lady at her saved men's-ladder slot; otherwise append.
    const combined = [...men];
    for (const lady of crossListedLadies) {
      const pos = lady.cross_gender_ladder_position;
      if (pos != null && pos >= 1 && pos <= combined.length) combined.splice(pos - 1, 0, lady);
      else combined.push(lady);
    }
    return combined;
  }, [allMembers, crossListedLadies]);

  const ladiesMembers = useMemo(
    () => allMembers.filter((m) => isLadiesGender(m.gender)).sort(sortByLadder),
    [allMembers]
  );

  const mixedMembersList = useMemo(
    () => [...allMembers].sort(sortByLadder),
    [allMembers]
  );

  useEffect(() => {
    // Saving one ladder refreshes all member rows. Keep the other ladder's
    // pending proposal instead of silently discarding it.
    setMenOrder((pending) => reconcilePendingOrder(pending, menMembers));
    setLadiesOrder((pending) => reconcilePendingOrder(pending, ladiesMembers));
    setMixedOrder((pending) => reconcilePendingOrder(pending, mixedMembersList));
  }, [members, menMembers, ladiesMembers, mixedMembersList]);

  const handleSave = useCallback(
    async (ordered: LadderMember[], genderFilter: string) => {
      setSaving(true);
      try {
        // Ladies shown on the men's ladder keep their own ladies' place: they are
        // saved separately as a men's-ladder listing, never in the men's order.
        const crossIds =
          genderFilter === "male"
            ? ordered.filter((p) => isLadiesGender(p.gender)).map((p) => p.id)
            : [];
        const ids = ordered
          .filter((p) => !(genderFilter === "male" && isLadiesGender(p.gender)))
          .map((p) => p.id);
        const { error: err } = await rpcExt("admin_reorder_ladder", {
          player_ids: ids,
          gender_filter: genderFilter,
        });
        if (err) throw err;
        if (genderFilter === "male" && crossGenderOn) {
          // Positions are the slot each lady occupies in the displayed men's list.
          const orderedCross = ordered
            .map((p, idx) => ({ p, idx }))
            .filter(({ p }) => isLadiesGender(p.gender))
            .sort((a, b) => a.idx - b.idx)
            .map(({ p }) => p.id);
          const { error: crossErr } = await rpcExt("admin_set_cross_gender_ladder", {
            p_club_id: clubId,
            p_member_ids: orderedCross,
          });
          if (crossErr) throw crossErr;
        }
        toast.success("Ladder order saved");
        if (genderFilter === "male") setMenOrder(null);
        else if (genderFilter === "female") setLadiesOrder(null);
        else setMixedOrder(null);
        queryClient.invalidateQueries({ queryKey: ["ladder"] });
        queryClient.invalidateQueries({ queryKey: ["club-members"] });
      } catch (e: any) {
        toast.error(e.message || "Failed to save order");
      } finally {
        setSaving(false);
      }
    },
    [queryClient, clubId, crossGenderOn]
  );

  // Propose (never save) a ladder order based on regional league history.
  const handleRefineFromLeague = useCallback(() => {
    if (!leagueStrength || leagueStrength.size === 0) {
      toast.error("No regional league history found for these members yet");
      return;
    }
    let moved = 0;
    let ranked = 0;
    if (mixedEnabled) {
      const res = refineOrderFromLeagueStats(mixedOrder ?? mixedMembersList, leagueStrength);
      setMixedOrder(res.order);
      moved += res.moved;
      ranked += res.order.length - res.unchangedWithoutData;
    } else {
      // Men's ladder ranks on men's-league form (which is what cross-listed
      // ladies have too); the ladies' ladder ranks on ladies-league form.
      const men = refineOrderFromLeagueStats(
        menOrder ?? menMembers,
        strengthSets?.mens ?? leagueStrength
      );
      setMenOrder(men.order);
      const ladies = refineOrderFromLeagueStats(
        ladiesOrder ?? ladiesMembers,
        strengthSets?.ladies ?? leagueStrength
      );
      setLadiesOrder(ladies.order);
      moved += men.moved + ladies.moved;
      ranked +=
        men.order.length - men.unchangedWithoutData + ladies.order.length - ladies.unchangedWithoutData;
    }
    if (moved === 0) {
      toast.success(`Ladder already matches league form (${ranked} league players checked)`);
    } else {
      toast.success(`Suggested ${moved} change${moved === 1 ? "" : "s"} from ${ranked} league players — review and save`);
    }
  }, [leagueStrength, strengthSets, mixedEnabled, mixedOrder, mixedMembersList, menOrder, menMembers, ladiesOrder, ladiesMembers]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return <p className="text-xs text-destructive">Failed to load members for ladder.</p>;
  }

  return (
    <div className="space-y-6">
      <AlertDialog open={ratingReview?.clubId === clubId} onOpenChange={(open) => { if (!open) setRatingReview(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Redo club ratings</AlertDialogTitle>
            <AlertDialogDescription>
              {ratingReview?.mixed
                ? "You combined the Men's and Ladies' ladders. Club ratings need to be reviewed for one mixed group."
                : "You separated the Men's and Ladies' ladders. Club ratings need to be reviewed separately for each group."}
              {" "}Existing ratings have not changed. Recalculating existing ratings for the new grouping is not available yet.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Later</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              setRatingReview(null);
              setSearchParams((current) => {
                const next = new URLSearchParams(current);
                next.set("tab", "ladder");
                next.set("view", "ratings");
                return next;
              });
            }}>Open Ratings</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {showSettings && <Card className="p-3 flex items-center gap-3">
        <Users className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Mixed ladder</p>
          <p className="text-xs text-muted-foreground">
            Combine all members into a single ladder instead of separate Men's and Ladies' ladders.
          </p>
        </div>
        <Switch aria-label="Mixed ladder" checked={mixedEnabled} disabled={!clubFlags || savingMixed} onCheckedChange={toggleMixed} />
      </Card>}

      {showSettings && <LadderConfigCard clubId={clubId} />}

      {!settingsOnly && <LadderPendingMovesCard clubId={clubId} />}

      {showSettings && !mixedEnabled && (
        <Card className="p-3 flex items-center gap-3">
          <ArrowRightLeft className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">Ladies may play and be ranked in the men's league</p>
            <p className="text-xs text-muted-foreground">
              Ladies who played men's league games this season or last are offered automatically when
              filling men's teams and are also shown on the men's ladder, keeping their place on the
              ladies' ladder. They may play at any men's league level.
              {clubFlags?.cross_gender_league_play_allowed == null
                ? " Currently following your league's setting."
                : ""}
            </p>
            {crossGenderOn && (
              <p className="text-xs text-muted-foreground mt-1">
                {crossListedLadies.length} lady player{crossListedLadies.length === 1 ? "" : "s"} qualify
              </p>
            )}
          </div>
          <Switch checked={crossGenderOn} onCheckedChange={toggleCrossGender} />
        </Card>
      )}

      {!settingsOnly && <>
      <Card className="p-3 flex items-center gap-3">
        <Sparkles className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Refine rankings from regional league stats</p>
          <p className="text-xs text-muted-foreground">
            Uses each member's regional league record — the league they play in, the position they
            usually play in their team and how often they win — to suggest a more accurate order.
            Members without league history stay exactly where they are. Refine prepares both ladders;
            save the Ladies' and Men's ladders separately when both show changes.
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {strengthLoading
              ? "Loading league history…"
              : `${leagueStrength?.size ?? 0} members have league history`}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8 text-xs gap-1 shrink-0"
          disabled={strengthLoading || !leagueStrength?.size}
          onClick={handleRefineFromLeague}
        >
          {strengthLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
          Refine
        </Button>
      </Card>


      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search members..."
          className="pl-9 h-9"
        />
      </div>

      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
        Drag members into the desired order, then save.
      </p>
      <p className="md:hidden text-xs text-muted-foreground italic -mt-4">
        On mobile: press &amp; hold the grip handle, then drag.
      </p>

      {mixedEnabled ? (
        <div className="grid grid-cols-1 gap-6">
          <GenderLadder
            title="Club Ladder"
            clubRatingFor={clubRatingFor}
            players={mixedMembersList}
            order={mixedOrder}
            setOrder={setMixedOrder}
            genderFilter="mixed"
            saving={saving}
            onSave={handleSave}
            searchQuery={searchQuery}
            leagues={leagues}
            affiliationsByMember={affiliationsByMember}
            sportyHqRatings={sportyHqRatings}
            associationNumbers={associationNumbers}
            leagueStrength={strengthSets?.ladies ?? leagueStrength}
            onAllocated={handleAllocated}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <GenderLadder
            title="Ladies' Ladder"
            clubRatingFor={clubRatingFor}
            players={ladiesMembers}
            order={ladiesOrder}
            setOrder={setLadiesOrder}
            genderFilter="female"
            saving={saving}
            onSave={handleSave}
            searchQuery={searchQuery}
            leagues={leagues}
            affiliationsByMember={affiliationsByMember}
            sportyHqRatings={sportyHqRatings}
            associationNumbers={associationNumbers}
            leagueStrength={leagueStrength}
            onAllocated={handleAllocated}
          />
          <GenderLadder
            title="Men's Ladder"
            clubRatingFor={clubRatingFor}
            players={menMembers}
            order={menOrder}
            setOrder={setMenOrder}
            genderFilter="male"
            saving={saving}
            onSave={handleSave}
            searchQuery={searchQuery}
            leagues={leagues}
            affiliationsByMember={affiliationsByMember}
            sportyHqRatings={sportyHqRatings}
            associationNumbers={associationNumbers}
            leagueStrength={strengthSets?.mens ?? leagueStrength}
            crossGender={crossGenderPlayers}
            onAllocated={handleAllocated}
          />
        </div>
      )}

      <LadderUnrankedCard clubId={clubId} />
      </>}
    </div>
  );
}
