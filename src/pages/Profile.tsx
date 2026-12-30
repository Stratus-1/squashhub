import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MemberBirthDateField, type MemberBirthDateHandle } from "@/components/MemberBirthDateField";
import { toTitleCase, formatPhoneNumber, validatePhoneNumber } from "@/lib/input-formatting";

import { SEO } from "@/components/SEO";
import { PersonOutline, PlayerAvatar } from "@/components/PlayerAvatar";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WindowMessages } from "@/components/WindowMessages";
import { cn } from "@/lib/utils";
import { useMemberFrame } from "@/lib/member-frame";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Pencil, Camera, Trash2, ScanFace, CheckCircle2 } from "lucide-react";
import { FaceEnrolmentDialog } from "@/components/FaceEnrolmentDialog";
import { GoBookCredentialsCard } from "@/components/GoBookCredentialsCard";
import { ChangePasswordCard } from "@/components/ChangePasswordCard";
import { NsaCredentialsCard } from "@/components/NsaCredentialsCard";
import {
  SkillsExpertiseFields,
  emptySkillsDraft,
  skillsDraftFromMember,
  skillsPatch,
  type SkillsDraft,
} from "@/components/SkillsExpertiseFields";
import { useHasCapability } from "@/hooks/use-club-capabilities";
import { skillLabel as skillTagLabel, normaliseSkills, parseOtherSkills } from "@/lib/member-skills";

import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { LeagueInterestSwitch } from "@/components/LeagueInterestSwitch";

import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useProfile } from "@/hooks/use-data";
import { useMyClubMember, useMyClub, useFeeCategories, SKILL_LEVELS, CLUB_MEMBER_COLUMNS, fetchClubMemberPrivateFields } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { toast } from "sonner";

function initialsFor(name?: string | null) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((p) => p[0]).join("").toUpperCase() || "??";
}

function validatePhone(phone: string) {
  const raw = phone.trim();
  if (!raw || raw === "+27") return null;
  const digitsOnly = raw.replace(/\D/g, "");
  if (digitsOnly.length < 9 || digitsOnly.length > 15) return "Please enter a valid phone number";
  return null;
}

function getAgeFromSaId(id: string): number | null {
  if (!/^\d{13}$/.test(id)) return null;
  const yy = parseInt(id.substring(0, 2), 10);
  const mm = parseInt(id.substring(2, 4), 10) - 1;
  const dd = parseInt(id.substring(4, 6), 10);
  const century = yy >= 0 && yy <= 30 ? 2000 : 1900;
  const birthDate = new Date(century + yy, mm, dd);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const mDiff = today.getMonth() - birthDate.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birthDate.getDate())) age--;
  return age >= 0 && age <= 120 ? age : null;
}

export default function Profile() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeMember } = useMemberContext();
  const { data: profile, isLoading } = useProfile();
  const { data: defaultClubMember, isLoading: memberLoading } = useMyClubMember();
  const memberPage = useMemberFrame();
  const { data: clubData } = useMyClub();
  const clubId = clubData?.club?.id;

  // If a different member is active (family account switching), fetch their club_member record
  const activeMemberId = activeMember?.id;
  const { data: switchedClubMember } = useQuery({
    queryKey: ["club-member-by-id", activeMemberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_members")
        .select(`${CLUB_MEMBER_COLUMNS}, fee_category:fee_category_id(id, name, annual_fee)`)
        .eq("id", activeMemberId!)
        .maybeSingle();
      if (error) throw error;
      if (data && (data as any).club_id) {
        const priv = await fetchClubMemberPrivateFields((data as any).club_id);
        const p = priv.get((data as any).id);
        if (p) Object.assign(data as any, { id_number: p.id_number ?? null, address: p.address ?? null });
      }
      return data;
    },
    enabled: !!activeMemberId && activeMemberId !== defaultClubMember?.id,
  });

  // Use switched member's record if active, otherwise default
  const clubMember = (activeMemberId && activeMemberId !== defaultClubMember?.id && switchedClubMember)
    ? switchedClubMember
    : defaultClubMember;

  const { data: feeCategories = [] } = useFeeCategories(clubId);
  const { format: fmtMoney } = useClubCurrency();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // League associations available at this member's home club, with the
  // member's current registration status + assigned number per association.
  const homeClubId = clubMember?.club_id as string | undefined;
  const homeClubMemberId = clubMember?.id as string | undefined;
  const homeClubEnabledAssocId = (clubMember as any)?.enable_league_association_id as string | null | undefined;

  const { data: leagueAssocs = [] } = useQuery({
    queryKey: ["profile-league-associations", homeClubId, homeClubMemberId],
    enabled: !!homeClubId && !!homeClubMemberId,
    queryFn: async () => {
      const [assocRes, affRes, regsRes, tenantsRes] = await Promise.all([
        fromExt("league_associations")
          .select("id, name, abbreviation, scope, platform_association_id")
          .eq("club_id", homeClubId!)
          .eq("active", true)
          .order("name", { ascending: true }),
        // Permanent affiliations — survive team/league rebuilds. Source of
        // truth for league_association_number + active state.
        fromExt("member_association_affiliations")
          .select("id, association_id, league_association_number, active, joined_at, deactivated_at")
          .eq("club_member_id", homeClubMemberId!),
        // Team-level registrations are still useful to know whether the
        // member is currently in a season roster (affects untick UX).
        fromExt("member_league_registrations")
          .select("id, league_association_number, league:leagues(id, association_id)")
          .eq("club_member_id", homeClubMemberId!),
        fromExt("clubs")
          .select("id, name, subdomain, tenant_type")
          .eq("tenant_type", "association"),
      ]);
      if (assocRes.error) throw assocRes.error;
      const affs = (affRes.data || []) as any[];
      const regs = (regsRes.data || []) as any[];
      const tenants = (tenantsRes.data || []) as any[];

      // Index permanent affiliations by association id.
      const affByAssoc: Record<string, any> = {};
      for (const af of affs) {
        affByAssoc[af.association_id] = af;
      }

      // Team-registration metadata (number fallback + roster presence).
      const numberByAssoc: Record<string, string> = {};
      const regIdsByAssoc: Record<string, string[]> = {};
      for (const r of regs) {
        const aid = r.league?.association_id as string | undefined;
        if (!aid) continue;
        regIdsByAssoc[aid] ||= [];
        regIdsByAssoc[aid].push(r.id);
        const num = (r.league_association_number || "").trim();
        if (num && !numberByAssoc[aid]) numberByAssoc[aid] = num;
      }

      return ((assocRes.data || []) as any[]).map((a) => {
        // Classify like LeagueParticipationPicker so we know whether ticking
        // this association should call provision-association-member.
        let kind: "internal" | "tenant" | "external_regional";
        let tenantSubdomain: string | null = null;
        if (a.scope === "internal") {
          kind = "internal";
        } else {
          let tenant: any | undefined;
          if (a.platform_association_id) {
            tenant = tenants.find((t) => t.id === a.platform_association_id);
          }
          if (!tenant) {
            const abbrLower = (a.abbreviation || "").toLowerCase();
            const nameLower = (a.name || "").toLowerCase();
            tenant = tenants.find(
              (t) =>
                (abbrLower && (t.subdomain || "").toLowerCase() === abbrLower) ||
                (nameLower && (t.name || "").toLowerCase() === nameLower),
            );
          }
          if (tenant) {
            kind = "tenant";
            tenantSubdomain = tenant.subdomain || null;
          } else {
            kind = "external_regional";
          }
        }

        const aff = affByAssoc[a.id];
        // Number priority: permanent affiliation row → fallback to any team reg.
        const permanentNumber = (aff?.league_association_number || "").trim();
        const number = permanentNumber || numberByAssoc[a.id] || "";
        const hasAffiliation = !!aff;
        const isActive = hasAffiliation ? aff.active === true : false;

        return {
          associationId: a.id as string,
          associationName: a.name as string,
          abbreviation: (a.abbreviation || null) as string | null,
          number,
          registrationIds: regIdsByAssoc[a.id] || [],
          kind,
          tenantSubdomain,
          // Permanent affiliation record id (if any)
          affiliationId: (aff?.id as string | undefined) || null,
          hasAffiliation,
          // True = currently active. Number is preserved either way.
          isActive,
          // Joined/deactivated timestamps for the history view.
          joinedAt: (aff?.joined_at as string | undefined) || null,
          deactivatedAt: (aff?.deactivated_at as string | undefined) || null,
          // Initial tick state seeds from active affiliation OR legacy
          // home-club enable flag OR team-roster presence (back-compat).
          isRegistered:
            isActive ||
            homeClubEnabledAssocId === a.id ||
            (regIdsByAssoc[a.id]?.length || 0) > 0,
        };
      });
    },
  });

  const [mode, setMode] = useState<"view" | "edit">("view");
  // Profile fields
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const phoneError = useMemo(() => validatePhoneNumber(phone), [phone]);
  const [uploading, setUploading] = useState(false);
  const [previewFile, setPreviewFile] = useState<string | null>(null);
  // Club member fields
  const [gender, setGender] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const birthDateRef = useRef<MemberBirthDateHandle>(null);
  const [address, setAddress] = useState("");
  const [skillLevel, setSkillLevel] = useState("");
  const [memberNumber, setMemberNumber] = useState("");
  const [feeCategoryId, setFeeCategoryId] = useState("");
  const [tickedAssociations, setTickedAssociations] = useState<Record<string, boolean>>({});
  const [leagueNumberDrafts, setLeagueNumberDrafts] = useState<Record<string, string>>({});
  const [skillsDraft, setSkillsDraft] = useState<SkillsDraft>(emptySkillsDraft());
  const skillsEnabled = useHasCapability("skills");

  const [didInitFromUrl, setDidInitFromUrl] = useState(false);

  const close = () => {
    const backgroundLocation = (location.state as any)?.backgroundLocation;
    if (backgroundLocation) { navigate(-1); return; }
    navigate("/dashboard");
  };
  /** Opened straight in the form, by a reminder: back to where that was. Otherwise back to the details. */
  const leaveForm = () => { if (searchParams.get("edit") === "1") close(); else setMode("view"); };

  const isViewingSwitchedMember = !!activeMemberId && activeMemberId !== defaultClubMember?.id;

  const resetDraft = () => {
    if (!profile && !clubMember) return;

    const sourceName = clubMember?.name || String((profile as any)?.name || "");
    const sourcePhone = clubMember?.phone || String((profile as any)?.phone || "");
    const sourceAvatar = clubMember ? (clubMember.avatar_url || "") : String((profile as any)?.avatar_url || "");

    setName(sourceName);
    setPhone(sourcePhone);
    setAvatarUrl(sourceAvatar);
    setPreviewFile(null);

    if (clubMember) {
      setGender(clubMember.gender || "");
      setIdNumber(clubMember.id_number || "");
      setAddress(clubMember.address || "");
      setSkillLevel(clubMember.skill_level || "");
      setMemberNumber(clubMember.club_member_number || "");
      setFeeCategoryId(clubMember.fee_category_id || "");
      setSkillsDraft(skillsDraftFromMember(clubMember));
      // plays_league + per-association ticks are seeded from the leagueAssocs query.
    }

  };

  useEffect(() => { resetDraft(); }, [profile, clubMember]);

  // Deep link from a communications action (e.g. /profile#skills) — scroll the
  // requested section into view once the member has loaded.
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (!hash || !clubMember) return;
    const t = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 250);
    return () => window.clearTimeout(t);
  }, [clubMember]);


  // Seed league number drafts + ticked state whenever the associations load.
  // Internal leagues (e.g. NIL) inherit the member's club number — never a
  // separate ID, since the league lives entirely inside the home club.
  useEffect(() => {
    if (!leagueAssocs.length) return;
    setLeagueNumberDrafts((prev) => {
      const next = { ...prev };
      for (const a of leagueAssocs) {
        if (next[a.associationId] !== undefined) continue;
        if (a.kind === "internal") {
          next[a.associationId] = a.number || (clubMember?.club_member_number ?? "");
        } else {
          next[a.associationId] = a.number || "";
        }
      }
      return next;
    });
    setTickedAssociations((prev) => {
      const next = { ...prev };
      for (const a of leagueAssocs) {
        if (next[a.associationId] === undefined) next[a.associationId] = a.isRegistered;
      }
      return next;
    });
  }, [leagueAssocs, clubMember?.club_member_number]);

  useEffect(() => {
    if (didInitFromUrl) return;
    const edit = searchParams.get("edit") === "1" || searchParams.get("mode") === "edit";
    if (edit) { setMode("edit"); setDidInitFromUrl(true); }
  }, [didInitFromUrl, searchParams]);

  const age = idNumber ? getAgeFromSaId(idNumber) : null;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    if (!file.type.startsWith("image/")) { toast.error("Please select an image file"); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5 MB"); return; }

    const localUrl = URL.createObjectURL(file);
    setPreviewFile(localUrl);
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const filePath = clubMember?.id ? `${user.id}/${clubMember.id}/profile.${ext}` : `${user.id}/profile.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("profile-pictures")
        .upload(filePath, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("profile-pictures").getPublicUrl(filePath);
      setAvatarUrl(`${urlData.publicUrl}?t=${Date.now()}`);
      toast.success("Photo uploaded");
    } catch (err: any) {
      toast.error(err?.message || "Upload failed");
      setPreviewFile(null);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemovePhoto = () => { setAvatarUrl(""); setPreviewFile(null); };
  const displayAvatar = previewFile || avatarUrl.trim() || null;

  const save = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Not signed in");
      const cleanName = name.trim();
      if (!cleanName) throw new Error("Name is required");
      if (cleanName.length > 100) throw new Error("Name must be less than 100 characters");
      const phoneErr = validatePhone(phone);
      if (phoneErr) throw new Error(phoneErr);

      // Derive plays_league + enable_league_association_id from the ticked associations.
      const tickedIds = leagueAssocs
        .map((a) => a.associationId)
        .filter((id) => tickedAssociations[id]);
      const derivedPlaysLeague = tickedIds.length > 0;
      // If exactly one association is ticked, set it as the home-club enable flag.
      // If multiple, keep the existing one if it's still ticked, else pick the first ticked.
      let derivedEnableAssocId: string | null = null;
      if (tickedIds.length === 1) {
        derivedEnableAssocId = tickedIds[0];
      } else if (tickedIds.length > 1) {
        derivedEnableAssocId =
          (homeClubEnabledAssocId && tickedIds.includes(homeClubEnabledAssocId)
            ? homeClubEnabledAssocId
            : tickedIds[0]) || null;
      }

      // For any newly-ticked TENANT association (e.g. LS), call provision so the
      // member is registered on the league tenant — that allocates their league
      // number AND seeds the pass-through fee on both sides. Skip if they were
      // already ticked (provision is idempotent but we avoid noisy calls).
      const newlyTickedTenants = leagueAssocs.filter(
        (a) =>
          tickedAssociations[a.associationId] &&
          !a.isActive &&
          a.kind === "tenant" &&
          a.tenantSubdomain,
      );
      for (const a of newlyTickedTenants) {
        try {
          const { error: provErr } = await supabase.functions.invoke(
            "provision-association-member",
            {
              body: {
                associationSubdomain: a.tenantSubdomain,
                homeClubId: homeClubId,
              },
            },
          );
          if (provErr) {
            console.warn("[profile] provision failed for", a.associationName, provErr);
            toast.error(`Couldn't register with ${a.abbreviation || a.associationName}: ${provErr.message || "provisioning failed"}`);
          }
        } catch (err: any) {
          console.warn("[profile] provision threw for", a.associationName, err);
        }
      }

      if (clubMember?.id) {
        const memberPatch: any = {
          name: cleanName,
          phone: phone.trim() || null,
          avatar_url: avatarUrl.trim() || null,
          gender: gender || null,
          id_number: idNumber.trim() || null,
          address: address.trim() || null,
          skill_level: skillLevel || null,
          club_member_number: memberNumber.trim() || null,
          fee_category_id: feeCategoryId || null,
          plays_league: derivedPlaysLeague,
          enable_league_association_id: derivedEnableAssocId,
          ...skillsPatch(skillsDraft),
        };

        const { error: memErr } = await fromExt("club_members")
          .update(memberPatch)
          .eq("id", clubMember.id);
        if (memErr) throw memErr;
        await birthDateRef.current?.save();

      } else {
        const { error } = await supabase.from("profiles").update({
          name: cleanName,
          phone: phone.trim() || null,
          avatar_url: avatarUrl.trim() || null,
        }).eq("id", user.id);
        if (error) throw error;
      }

      // Persist permanent affiliations: upsert one row per association whose
      // tick state changed. Numbers are NEVER deleted — we only flip active.
      // If the user enters a number for an association that doesn't yet
      // have a permanent row, create one (manual external-regional case).
      if (clubMember?.id) {
        for (const a of leagueAssocs) {
          const ticked = !!tickedAssociations[a.associationId];
          // Internal leagues ALWAYS mirror club_member_number — overrides drafts.
          const effectiveNumber = a.kind === "internal"
            ? memberNumber.trim()
            : (leagueNumberDrafts[a.associationId] ?? "").trim();

          if (a.kind === "internal" && ticked && !effectiveNumber) {
            throw new Error(`${a.associationName} uses your club member number — please set a member number first`);
          }

          if (a.hasAffiliation && a.affiliationId) {
            // Toggle active flag if it changed; for internal, also keep the number
            // in sync with club_member_number (even if it changed). External/tenant
            // numbers are permanent once set.
            const patch: any = {};
            if (ticked !== a.isActive) patch.active = ticked;
            if (a.kind === "internal") {
              if (effectiveNumber && effectiveNumber !== a.number) {
                patch.league_association_number = effectiveNumber;
              }
            } else if (!a.number && effectiveNumber) {
              patch.league_association_number = effectiveNumber;
            }
            if (Object.keys(patch).length > 0) {
              const { error: affErr } = await fromExt("member_association_affiliations")
                .update(patch)
                .eq("id", a.affiliationId);
              if (affErr) throw affErr;
            }
          } else if (ticked) {
            // No affiliation row yet (e.g. external regional like NSA, or first-time internal).
            // Tenant associations were just provisioned above and the edge function
            // creates the affiliation row; skip here to avoid race.
            if (a.kind === "tenant") continue;
            const { error: insErr } = await fromExt("member_association_affiliations")
              .insert({
                club_member_id: clubMember.id,
                association_id: a.associationId,
                league_association_number: effectiveNumber || null,
                active: true,
              });
            if (insErr) throw insErr;
          }

          // Back-compat: also write the number onto any season-team
          // registration rows that are still blank (so existing UI bits
          // that read from member_league_registrations keep working).
          if (ticked && effectiveNumber && !a.number && a.registrationIds.length > 0) {
            const { error: regErr } = await fromExt("member_league_registrations")
              .update({ league_association_number: effectiveNumber })
              .in("id", a.registrationIds);
            if (regErr) throw regErr;
          }
        }
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", user?.id] }),
        queryClient.invalidateQueries({ queryKey: ["my-club-member"] }),
        queryClient.invalidateQueries({ queryKey: ["club-members"] }),
        queryClient.invalidateQueries({ queryKey: ["my-league-registration"] }),
        queryClient.invalidateQueries({ queryKey: ["profile-league-associations"] }),
        queryClient.invalidateQueries({ queryKey: ["club-member-by-id", activeMemberId] }),
      ]);
      toast.success("Profile updated");
      setPreviewFile(null);
    },
    onError: (e: any) => toast.error(e?.message || "Failed to update profile"),
  });

  const selectClasses = "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
  const profileViewData = clubMember ? {
    name: clubMember.name || String((profile as any)?.name || ""),
    email: clubMember.email || String((profile as any)?.email || ""),
    phone: clubMember.phone || String((profile as any)?.phone || ""),
    avatar_url: clubMember.avatar_url || (!isViewingSwitchedMember ? (profile as any)?.avatar_url || null : null),
  } : profile;

  return (
    <Dialog open onOpenChange={(open) => (!open ? close() : null)}>
      <DialogContent className={cn("w-[calc(100vw-1rem)] sm:max-w-lg max-h-[calc(100dvh-2rem)] sm:max-h-[85dvh] overflow-y-auto overscroll-contain p-4 sm:p-6", memberPage && "member-profile")}>
        <SEO title="Profile" description="Your profile details." path="/profile" noIndex />
        <DialogHeader>
          <DialogTitle>{mode === "edit" ? `Edit profile${isViewingSwitchedMember ? ` — ${activeMember?.name || ""}` : ""}` : `Profile details${isViewingSwitchedMember ? ` — ${activeMember?.name || ""}` : ""}`}</DialogTitle>
        </DialogHeader>

        {isLoading || memberLoading ? (
          <div className="py-10 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : !profile && !clubMember ? (
          <Card className="p-4 text-sm text-muted-foreground">Could not load your profile.</Card>
        ) : mode === "view" ? (
          <ViewMode
            profile={profileViewData}
            clubMember={clubMember}
            feeCategories={feeCategories}
            close={close}
            setMode={setMode}
          />
        ) : (
          <div className="space-y-3">
            <div id="avatar-picker" className="flex flex-col items-center gap-3 py-2">
              <div className="relative">
                <div className="w-20 h-20 rounded-full overflow-hidden bg-muted border-2 border-border flex items-center justify-center">
                  {displayAvatar ? (
                    <img src={displayAvatar} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    isRiversideMemberPilot(clubData?.club) ? <PersonOutline gender={gender} className="w-3/5 h-3/5 text-muted-foreground" />
                      : <span className="text-xl font-bold font-heading text-muted-foreground">{initialsFor(name)}</span>
                  )}
                  {uploading && (
                    <div className="absolute inset-0 rounded-full bg-background/60 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-primary" />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md hover:bg-primary/90 transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  aria-label="Change profile picture"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  <Camera className="w-3 h-3 mr-1" />{displayAvatar ? "Change photo" : "Upload photo"}
                </Button>
                {displayAvatar && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 text-xs text-destructive hover:text-destructive" onClick={handleRemovePhoto} disabled={uploading}>
                    <Trash2 className="w-3 h-3 mr-1" />Remove
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Full Name *</Label>
              <Input value={name} onChange={(e) => setName(toTitleCase(e.target.value))} placeholder="Your name" />
            </div>
            <div className="space-y-1.5">
              <Label>Gender Group</Label>
              <select className={selectClasses} value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">— Select —</option>
                <option value="Men">Men</option>
                <option value="Ladies">Ladies</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>ID Number</Label>
              <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} placeholder="Optional: South African ID or its first 6 digits" maxLength={13} />
              {age !== null && <p className="text-xs text-muted-foreground">Age: {age} years old</p>}
            </div>
            <MemberBirthDateField ref={birthDateRef} memberId={clubMember?.id} idNumber={idNumber} />
            <div className="space-y-1.5">
              <Label>Mobile Number</Label>
              <Input value={phone} onChange={(e) => setPhone(formatPhoneNumber(e.target.value))} placeholder="+27 82 123 4567" />
              {phoneError && <p className="text-[10px] text-destructive">{phoneError}</p>}
              <p className="text-[10px] text-muted-foreground">International format, e.g. +27821234567</p>
            </div>
            <div className="space-y-1.5">
              <Label>Address</Label>
              <Input value={address} onChange={(e) => setAddress(toTitleCase(e.target.value))} placeholder="Optional" />
            </div>

            {clubMember && (
              <>
                <div className="border-t border-border pt-3 mt-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Club Details</p>
                </div>
                <div className="space-y-1.5">
                  <Label>Club Member Number</Label>
                  <Input value={memberNumber} onChange={(e) => setMemberNumber(e.target.value)} placeholder="Optional" />
                </div>
                <div className="space-y-1.5">
                  <Label>Skill Level</Label>
                  <select className={selectClasses} value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)}>
                    <option value="">— Select —</option>
                    {SKILL_LEVELS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
                {feeCategories.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Fee Category</Label>
                    {clubMember?.fee_category_id ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2">
                          <span className="text-sm font-medium">
                            {(() => {
                              const assigned = feeCategories.find((cat) => cat.id === clubMember.fee_category_id);
                              return assigned
                                ? `${assigned.name} (${fmtMoney(assigned.annual_fee)}/yr)`
                                : "Already assigned";
                            })()}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Your fee category is managed by the club — contact your club administrator to change it.
                        </p>
                      </div>
                    ) : (
                      <>
                        <select className={selectClasses} value={feeCategoryId} onChange={(e) => setFeeCategoryId(e.target.value)}>
                          <option value="">— Select category —</option>
                          {feeCategories.map((cat) => (
                            <option key={cat.id} value={cat.id}>{cat.name} ({fmtMoney(cat.annual_fee)}/yr)</option>
                          ))}
                        </select>
                        {age !== null && !feeCategoryId && (
                          <p className="text-xs text-amber-600">
                            💡 Suggestion: {age < 25 ? "Student" : age >= 60 ? "Pensioner" : "Normal member"} based on age
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}

                {skillsEnabled && (
                  <div id="skills" className="border-t border-border pt-3 mt-3 space-y-3 scroll-mt-24">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Skills &amp; Expertise</p>
                    <SkillsExpertiseFields value={skillsDraft} onChange={setSkillsDraft} compact />
                  </div>
                )}


                {leagueAssocs.length > 0 && (
                  <div className="border-t border-border pt-3 mt-3 space-y-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">League Participation</p>
                    <p className="text-[10px] text-muted-foreground -mt-2">
                      Tick a league to play and pay its fees. Untick to pause — your number is kept on file and reactivates instantly when you re-tick.
                    </p>
                    {leagueAssocs.map((a) => {
                      const ticked = !!tickedAssociations[a.associationId];
                      const isInternal = a.kind === "internal";
                      // Internal leagues always lock to the home club number.
                      const draft = isInternal
                        ? (clubMember?.club_member_number || leagueNumberDrafts[a.associationId] || "")
                        : (leagueNumberDrafts[a.associationId] ?? "");
                      const locked = isInternal || !!a.number;
                      return (
                        <div key={a.associationId} className="space-y-1">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id={`assoc-${a.associationId}`}
                              checked={ticked}
                              onChange={(e) =>
                                setTickedAssociations((prev) => ({
                                  ...prev,
                                  [a.associationId]: e.target.checked,
                                }))
                              }
                            />
                            <Label htmlFor={`assoc-${a.associationId}`} className="text-sm font-medium">
                              {a.associationName}
                              {a.abbreviation ? ` (${a.abbreviation})` : ""}
                            </Label>
                            {isInternal && (
                              <span className="text-[10px] text-muted-foreground italic">(internal)</span>
                            )}
                            {a.hasAffiliation && !a.isActive && (
                              <span className="text-[10px] text-muted-foreground italic">
                                (paused — number {a.number || "—"})
                              </span>
                            )}
                          </div>
                          {ticked && (
                            <div className="pl-6 space-y-1">
                              <Input
                                value={draft}
                                disabled={locked}
                                onChange={(e) =>
                                  setLeagueNumberDrafts((prev) => ({
                                    ...prev,
                                    [a.associationId]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  isInternal
                                    ? "Uses your club number"
                                    : `${a.abbreviation || a.associationName} number (e.g. NSF7570)`
                                }
                              />
                              <p className="text-[10px] text-muted-foreground">
                                {isInternal
                                  ? "Internal league — uses your club member number automatically."
                                  : locked
                                    ? "Number on file — kept permanently. Contact a club admin to change."
                                    : a.kind === "tenant"
                                      ? "A number will be auto-allocated when you save."
                                      : "Enter your number once. After saving it's locked to you."}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {memberPage && <WindowMessages />}
            <DialogFooter>
              <Button variant="outline" onClick={() => { resetDraft(); leaveForm(); }} disabled={save.isPending}>Cancel</Button>
              {/* Given here, so it is skipped when the form was closed while it was still saving. */}
              <Button onClick={() => save.mutate(undefined, { onSuccess: leaveForm })} disabled={save.isPending || uploading}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------- View mode extracted for readability ---------- */
/** "Label: value". The member design lays it out as a line, see .member-profile in index.css. */
const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <p className="member-profile-detail text-xs text-muted-foreground"><span>{label}<i className="not-italic">: </i></span><span>{children}</span></p>
);

function ViewMode({
  profile,
  clubMember,
  feeCategories,
  close,
  setMode,
}: {
  profile: any;
  clubMember: any;
  feeCategories: any[];
  close: () => void;
  setMode: (m: "edit") => void;
}) {
  const memberPage = useMemberFrame();
  const skillsCapEnabled = useHasCapability("skills");
  const { data: club } = useMyClub();
  const { format: fmtMoney } = useClubCurrency();
  const faceRequired = !!(club as any)?.face_enrolment_required;
  const [showInactive, setShowInactive] = useState(false);
  const [showFaceEnrolment, setShowFaceEnrolment] = useState(false);
  const hasFaceEnrolled = !!clubMember?.face_consent_at;
  const email = profile.email as string | null;
  const rank = typeof clubMember?.ladder_position === "number" ? clubMember.ladder_position : null;
  const skillLabel = clubMember?.skill_level
    ? SKILL_LEVELS.find((s) => s.value === clubMember.skill_level)?.label || clubMember.skill_level
    : null;
  const feeCategory = feeCategories.find((c: any) => c.id === clubMember?.fee_category_id);

  const { data: affiliations = [] } = useQuery({
    queryKey: ["profile-affiliations-view", clubMember?.id],
    enabled: !!clubMember?.id,
    queryFn: async () => {
      const { data, error } = await fromExt("member_association_affiliations")
        .select("id, league_association_number, active, joined_at, deactivated_at, association:league_associations(id, name, abbreviation)")
        .eq("club_member_id", clubMember.id)
        .order("active", { ascending: false })
        .order("joined_at", { ascending: true });
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  // The same answer the form uses: the member's own date, or only that there is one.
  const { data: birth } = useQuery({
    queryKey: ["member-birth-date", clubMember?.id],
    enabled: memberPage && !!clubMember?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("member_birth_date_get", { p_member_id: clubMember.id });
      if (error) throw error;
      return data as { on_record: boolean; age: number | null; date_of_birth: string | null; can_store: boolean };
    },
  });
  // Member pages also show what isn't filled in yet, so the member sees what the club is missing.
  const missing = memberPage ? <span className="font-normal text-muted-foreground">Not filled in</span> : null;
  const addSkills = () => { setMode("edit"); window.setTimeout(() => document.getElementById("skills")?.scrollIntoView({ block: "start" }), 50); };

  const activeAffs = affiliations.filter((a) => a.active);
  const inactiveAffs = affiliations.filter((a) => !a.active);

  return (
    <div className="member-profile-view space-y-4">
      <Card className="border-border/60">
        <CardContent className="p-4 flex items-start gap-4">
          <div className="shrink-0">
            <PlayerAvatar initials={initialsFor(profile.name)} gender={isRiversideMemberPilot(club?.club) ? clubMember?.gender ?? null : undefined} rank={rank} avatarUrl={profile.avatar_url || null} size="lg" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-base font-semibold font-heading truncate">{profile.name || "—"}</p>
            <p className="text-xs text-muted-foreground truncate">{email || "—"}</p>
            {profile.phone && <p className="text-xs text-muted-foreground truncate"><span className="member-profile-old">📱 </span>{profile.phone}</p>}
            {clubMember?.gender && <p className="text-xs text-muted-foreground first-letter:uppercase">{clubMember.gender}</p>}
          </div>
        </CardContent>
      </Card>

      {clubMember && (
        <Card className="border-border/60">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Club Details</p>
            {clubMember.club_member_number && (
              <Detail label="Member #">{clubMember.club_member_number}</Detail>
            )}
            {memberPage && rank && <Detail label="Ladder">Number {rank}</Detail>}
            {(skillLabel || missing) && <Detail label={memberPage ? "Skill level" : "Skill"}>{skillLabel || missing}</Detail>}
            {feeCategory && <Detail label="Fee">{feeCategory.name} ({fmtMoney(feeCategory.annual_fee)}/yr)</Detail>}
            {birth && birth.can_store !== false && <Detail label="Date of birth">{birth.date_of_birth ? format(parseISO(birth.date_of_birth), "d MMM yyyy") : birth.on_record ? "On record" : missing}</Detail>}
            {(clubMember.address || missing) && <Detail label="Address">{clubMember.address || missing}</Detail>}
            {clubMember.id_number && <Detail label="ID">•••••{clubMember.id_number.slice(-4)}</Detail>}
            <div className="pt-2"><LeagueInterestSwitch clubMemberId={clubMember.id} /></div>
          </CardContent>
        </Card>
      )}

      {/* Beside the club details on a computer. */}
      <div className="member-profile-side space-y-4">
      {clubMember && skillsCapEnabled && (() => {
        const tags = normaliseSkills((clubMember as any).skills);
        const others = parseOtherSkills((clubMember as any).skills_other);
        const occupation = String((clubMember as any).occupation || "").trim();
        const volunteer = !!(clubMember as any).volunteer_willing;
        const empty = !tags.length && !others.length && !occupation && !volunteer;
        return (
          <Card className="border-border/60">
            <CardContent className="p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Skills &amp; Expertise</p>
              {empty && memberPage ? (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">Coaching, refereeing, first aid, your own work: what could you help the club with?</p>
                  <Button variant="outline" onClick={addSkills}>Add your skills</Button>
                </div>
              ) : empty ? (
                <p className="text-xs text-muted-foreground">
                  Not completed yet — tap Edit to tell the club what you could help with.
                </p>
              ) : (
                <>
                  {occupation && <Detail label="Occupation">{occupation}</Detail>}
                  {(tags.length > 0 || others.length > 0) && (
                    <div className="flex flex-wrap gap-1">
                      {tags.map((t) => (
                        <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{skillTagLabel(t)}</span>
                      ))}
                      {others.map((t) => (
                        <span key={`o-${t}`} className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{t}</span>
                      ))}
                    </div>
                  )}
                  <Detail label="Willing to volunteer">{volunteer ? "Yes" : "No"}</Detail>
                </>
              )}
            </CardContent>
          </Card>
        );
      })()}


      {clubMember && faceRequired && (
        <Card className="border-border/60">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <ScanFace className="w-3.5 h-3.5" /> Face Recognition
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {hasFaceEnrolled
                    ? "Your face is enrolled. Re-scan if your appearance has changed or the door doesn't recognise you."
                    : "Scan your face once — used to open the club's door reader automatically."}
                </p>
              </div>
              {hasFaceEnrolled && (
                <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
              )}
            </div>
            <Button
              size="sm"
              variant={hasFaceEnrolled ? "outline" : "default"}
              className="w-full gap-1.5"
              onClick={() => setShowFaceEnrolment(true)}
            >
              <ScanFace className="w-3.5 h-3.5" />
              {hasFaceEnrolled ? "Re-scan face" : "Scan your face"}
            </Button>
          </CardContent>
        </Card>
      )}

      <FaceEnrolmentDialog open={showFaceEnrolment} onClose={() => setShowFaceEnrolment(false)} />

      {clubMember && affiliations.length > 0 && (
        <Card className="border-border/60">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">System Leagues</p>
              {inactiveAffs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowInactive((v) => !v)}
                  className="text-[10px] text-primary hover:underline"
                >
                  {showInactive ? "Hide inactive" : `Show inactive (${inactiveAffs.length})`}
                </button>
              )}
            </div>
            {activeAffs.length === 0 && (
              <p className="text-xs text-muted-foreground">No active league affiliations.</p>
            )}
            {activeAffs.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs">
                <span className="truncate">
                  <span className="font-medium">{a.association?.abbreviation || a.association?.name}</span>
                  {a.association?.abbreviation && a.association?.name ? ` — ${a.association.name}` : ""}
                </span>
                <span className="text-muted-foreground font-mono">{a.league_association_number || "—"}</span>
              </div>
            ))}
            {showInactive && inactiveAffs.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs opacity-60">
                <span className="truncate">
                  <span className="font-medium line-through">{a.association?.abbreviation || a.association?.name}</span>
                  <span className="ml-1 italic">(paused)</span>
                </span>
                <span className="text-muted-foreground font-mono">{a.league_association_number || "—"}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {clubMember && (() => {
        const nsaAff = activeAffs.find((a: any) =>
          /nsa|northern/i.test(
            `${a.association?.abbreviation || ""} ${a.association?.name || ""}`,
          ) || /^NSF\d+$/i.test(a.league_association_number || ""),
        );
        if (!nsaAff) return null;
        return (
          <NsaCredentialsCard
            clubMemberId={clubMember.id}
            nsaNumber={nsaAff.league_association_number}
          />
        );
      })()}

      {clubMember &&
        !(club as any)?.club?.gobook_api_enabled &&
        ((club as any)?.club?.uses_gobook || /csir/i.test((club as any)?.club?.name || "")) && (
        <GoBookCredentialsCard clubMemberId={clubMember.id} />
      )}

      <ChangePasswordCard />
      </div>

      {/* Not behind the face scan: its own messages would then show where nobody sees them. */}
      {memberPage && !showFaceEnrolment && <WindowMessages />}
      <DialogFooter>
        <Button variant="outline" onClick={close}>Done</Button>
        <Button className="gap-1.5" onClick={() => setMode("edit")}>
          <Pencil className="w-3.5 h-3.5" /> Edit
        </Button>
      </DialogFooter>
    </div>
  );
}
