import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { filterActiveLeagues } from "@/lib/leagues/archive";

export interface Club {
  id: string;
  name: string;
  subdomain?: string;
  logo_url?: string;
  /** Its colours, one of CLUB_THEMES; empty for a club that has not chosen. */
  theme?: string | null;
  address?: string;
  email?: string;
  phone?: string;
  payment_gateway?: string;
  payment_gateways?: string[] | null;
  payment_gateway_public_key?: string;
  member_fee_annual?: number;
  member_fee_due_month?: number;
  fee_reminder_days_before?: number;
  chairman_member_id?: string;
  vice_chairman_member_id?: string;
  secretary_member_id?: string;
  club_captain_member_id?: string;
  club_manager_member_id?: string;
  league_captain_member_id?: string;
  general_management_member_id?: string;
  treasurer_member_id?: string;
  member_number_prefix?: string;
  member_number_length?: number;
  member_number_start?: number;
  member_number_plain?: boolean;
  challenge_levels_up?: number;
  mixed_ladder_enabled?: boolean;
  light_fee_per_hour?: number;
  lights_integration_enabled?: boolean;
  honesty_bar_enabled?: boolean;
  face_enrolment_required?: boolean;
  tenant_type?: string;
  league_member_annual_fee?: number;
  league_fee_due_month?: number;
  league_fee_due_day?: number;
  payment_gateway_fee_percent?: number | null;
  gateway_fee_pct_card_local?: number | null;
  gateway_fee_pct_card_intl?: number | null;
  gateway_fee_pct_wallet?: number | null;
  gateway_fee_pct_capitec?: number | null;
  booking_slot_minutes?: number;
  booking_open_time?: string;
  booking_last_slot_time?: string;

  peak_weekday_start?: string;
  peak_weekday_end?: string;
  peak_weekend_start?: string;
  peak_weekend_end?: string;
  peak_day_overrides?: Record<string, { start?: string; end?: string; off?: boolean }>;
  max_peak_bookings_per_day?: number;
  max_bookings_per_day?: number;
  block_back_to_back_bookings?: boolean;
  peak_limit_off_same_day?: boolean;
  max_member_events_per_month?: number;
  uses_gobook?: boolean;
  gobook_url?: string;
  external_booking_provider?: string | null;
  external_booking_url?: string | null;
  external_booking_label?: string | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
  participation_active?: boolean;
  sla_accepted_at?: string | null;
  sla_accepted_by?: string | null;
  sla_accepted_name?: string | null;
  sla_accepted_role?: string | null;
  sla_version?: string | null;
  sla_billing_option?: "monthly" | "biannual_upfront" | "annual_upfront" | null;
  show_delegates_on_landing?: boolean;
  currency_code?: string | null;
  currency_symbol?: string | null;
  baseline_currency?: string | null;
}


export interface ClubMember {
  id: string;
  club_id: string;
  user_id?: string;
  name?: string;
  email?: string;
  role: "captain" | "admin" | "member" | "visitor" | "staff";
  club_member_number?: string;
  plays_league: boolean;
  ladder_position?: number;
  id_number?: string;
  gender?: string;
  phone?: string;
  address?: string;
  fee_category_id?: string;
  is_non_playing?: boolean;
  avatar_url?: string | null;
  joined_at: string;
  updated_at: string;
  profiles?: { name: string; email: string; phone?: string; avatar_url?: string };
  fee_category?: MemberFeeCategory;
  skill_level?: string;
  status?: "active" | "suspended" | "resigned";
}

export const SKILL_LEVELS = [
  { value: "advanced", label: "Advanced", order: 1 },
  { value: "intermediate", label: "Intermediate", order: 2 },
  { value: "beginner", label: "Beginner", order: 3 },
] as const;

// Legacy skill values are mapped to the current 3-tier scale so existing
// member records still resolve to a valid label / order.
const LEGACY_SKILL_MAP: Record<string, string> = {
  elite: "advanced",
  league_player: "advanced",
  club_player: "intermediate",
  social_player: "beginner",
};

function normalizeSkillValue(level?: string | null): string | null {
  if (!level) return null;
  return LEGACY_SKILL_MAP[level] ?? level;
}

export function getSkillOrder(level?: string | null): number {
  const v = normalizeSkillValue(level);
  const found = SKILL_LEVELS.find(s => s.value === v);
  return found ? found.order : 99;
}

export function getSkillLabel(level?: string | null): string {
  const v = normalizeSkillValue(level);
  const found = SKILL_LEVELS.find(s => s.value === v);
  return found ? found.label : "";
}

export interface MemberFeeCategory {
  id: string;
  club_id: string;
  name: string;
  description?: string;
  annual_fee: number;
  sort_order: number;
  fee_class: "club_income" | "pass_through";
  is_non_playing?: boolean;
  qualifying_min_age?: number | null;
  qualifying_under_age?: number | null;
}

export interface LeagueAssociation {
  id: string;
  club_id: string;
  name: string;
  abbreviation?: string;
  contact_email?: string;
  contact_phone?: string;
  website?: string;
  fee_annual?: number;
  fee_due_month?: number;
  fee_payable_to?: string;
  fee_payment_details?: string;
  fee_class: "club_income" | "pass_through";
  platform_association_id?: string | null;
  scope?: "internal" | "region";
  /** Singles, doubles or hybrid league. Display/structural marker only — defaults to singles. */
  discipline?: "singles" | "doubles" | "hybrid";
  /** Competition category — mens | ladies | mixed | open. */
  category?: "mens" | "ladies" | "mixed" | "open" | null;
  /** Mixed only: require a mixed-gender pair/team. Never applies to Open. */
  require_mixed_pair?: boolean;
  external_source?: string | null;
  external_club_id?: string | null;
}

export interface League {
  id: string;
  club_id: string;
  association_id?: string;
  name: string;
  code?: string;
  nsa_team_id?: string | null;
  logo_url?: string | null;
  season_year?: number | null;
  level?: number | null;
  is_reserve?: boolean | null;
  /** NSA competition label, e.g. "Ladies 1st". */
  division?: string | null;
  /** Competition category — mens | ladies | mixed | open. */
  category?: "mens" | "ladies" | "mixed" | "open" | null;
  /** Set when the season was explicitly archived by an admin. */
  archived_at?: string | null;
  /** Owning season for this team; pair and fixture data inherit this value. */
  season_id?: string | null;
}

export interface NationalBodyFee {
  id: string;
  club_id: string;
  body_name: string;
  abbreviation?: string;
  fee_annual?: number;
  fee_due_month?: number;
  fee_payable_to?: string;
  fee_payment_details?: string;
  fee_class: "club_income" | "pass_through";
  show_on_landing?: boolean;
}

export interface MemberLeagueRegistration {
  id: string;
  club_member_id: string;
  league_id: string;
  league_association_number?: string;
  ssa_number?: string;
  player_rank?: number;
}

/** Get the current user's membership for the active tenant when one is selected */
export function useMyClub() {
  const { user } = useAuth();
  const { club: contextClub, subdomain } = useClubContext();
  const activeClubId = contextClub?.id;

  const result = useQuery({
    queryKey: ["my-club", user?.id, activeClubId ?? subdomain ?? null],
    queryFn: async () => {
      let query = fromExt("club_members")
        .select("club_id, role, clubs:club_id(*)")
        .eq("user_id", user!.id)
        .order("joined_at", { ascending: true });

      if (activeClubId) {
        query = query.eq("club_id", activeClubId);
      }

      const { data, error } = await query.limit(1).maybeSingle();
      if (error) throw error;
      if (!data) {
        // No membership in the tenant club: the club itself is supplied live
        // from the tenant context below (never a snapshot cached here).
        return activeClubId ? { membership: null as any, club: null as unknown as Club } : null;
      }
      return { membership: { club_id: data.club_id, role: data.role }, club: data.clubs as Club };
    },
    enabled: !!user && (!subdomain || !!activeClubId),
  });

  // The tenant club arrives in two parts (public row, then signed-in booking
  // settings such as slot length). Merge it at render time so a snapshot taken
  // before the second part loaded can never leave pages on default settings.
  const data = useMemo(() => mergeTenantClub(result.data, contextClub), [result.data, contextClub]);
  return { ...result, data } as typeof result;
}

/** Fill the membership club with the live tenant club's settings (same club only). */
export function mergeTenantClub<T extends { membership: any; club: Club } | null | undefined>(
  data: T,
  contextClub: any,
): T {
  if (!data || !contextClub) return data;
  const club: any = data.club;
  if (!club) return { ...data, club: contextClub } as T;
  if (club.id !== contextClub.id) return data;
  const merged: any = { ...club };
  for (const [k, v] of Object.entries(contextClub)) {
    if (merged[k] === undefined || merged[k] === null) merged[k] = v;
  }
  return { ...data, club: merged } as T;
}

/** Resolve the current user's platform role without treating the initial query as "not admin". */
export function useSuperAdminStatus() {
  const { user } = useAuth();
  const { data: superRoles, isPending } = useQuery({
    queryKey: ["my-super-roles", user?.id],
    queryFn: async () => {
      if (!user) return [] as string[];
      const { data: rows } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      return (rows || []).map((r: any) => r.role as string);
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });
  return {
    isSuperAdmin: (superRoles || []).includes("admin") || (superRoles || []).includes("moderator"),
    isLoading: !!user && isPending,
  };
}

/** Check if user is club admin (or platform super-admin or club delegate) */
export function useIsClubAdmin() {
  const { user } = useAuth();
  const { data } = useMyClub();
  const { isSuperAdmin } = useSuperAdminStatus();
  // Check if user holds a delegate position (Chairman / Secretary / Club Captain / Treasurer) at the active club
  const clubId = data?.club?.id;
  const { data: isDelegate } = useQuery({
    queryKey: ["my-delegate-flag", user?.id, clubId],
    queryFn: async () => {
      if (!user || !clubId) return false;
      const { data: members } = await fromExt("club_members")
        .select("id")
        .eq("club_id", clubId)
        .eq("user_id", user.id);
      const memberIds = (members || []).map((m: any) => m.id);
      if (memberIds.length === 0) return false;
      const club: any = data?.club;
      return [club?.chairman_member_id, club?.vice_chairman_member_id, club?.secretary_member_id, club?.club_captain_member_id, club?.club_manager_member_id, club?.treasurer_member_id]
        .filter(Boolean)
        .some((id: string) => memberIds.includes(id));
    },
    enabled: !!user && !!clubId,
    staleTime: 60 * 1000,
  });
  // Note: 'captain' is a TEAM captain (league-scoped), NOT a full club admin.
  return isSuperAdmin || data?.membership?.role === "admin" || !!isDelegate;
}


/** Check if user is a platform super-admin (or moderator) */
export function useIsSuperAdmin() {
  return useSuperAdminStatus().isSuperAdmin;
}


/**
 * Columns of club_members readable by any club member. `id_number` and `address`
 * are private PII: the database only exposes them to the member themselves and to
 * club admins, through the club_member_private_fields() function.
 */
export const CLUB_MEMBER_COLUMNS = "is_non_playing,ladder_admin_status,id,club_id,user_id,role,club_member_number,plays_league,ladder_position,cross_gender_ladder_position,joined_at,updated_at,fee_category_id,phone,name,email,gender,skill_level,avatar_url,home_club_id,enable_league_association_id,is_league_only_membership,pending_captain_claim,face_consent_at,face_provisioned_at,face_provider_person_id,home_club_name,status,ranking_points,access_suspended_at,suspension_status,suspension_reason,suspension_outstanding,suspended_at,suspension_cleared_at,suspension_manual,whatsapp_opt_out,billing_exempt,person_id,occupation,skills,skills_other,volunteer_willing,skills_updated_at,is_pending_approval,applied_at,approved_at,approved_by,gobook_client_id,gobook_client_name,gobook_linked_at,sms_opt_out";

/** Fetches id_number/address for members the current user is allowed to see (self or club admin). */
export async function fetchClubMemberPrivateFields(clubId: string) {
  const { data } = await (supabase as any).rpc("club_member_private_fields", { _club_id: clubId });
  const map = new Map<string, { id_number?: string | null; address?: string | null }>();
  for (const row of (data as any[]) || []) map.set(row.member_id, { id_number: row.id_number, address: row.address });
  return map;
}

/** Get the current user's own club member record */
export function useMyClubMember() {
  const { user } = useAuth();
  const { data: clubData } = useMyClub();
  const clubId = clubData?.club?.id;
  return useQuery({
    queryKey: ["my-club-member", user?.id, clubId],
    queryFn: async () => {
      // Use limit(1) instead of maybeSingle() because a user can have
      // multiple club_member rows (family accounts / duplicates).
      const { data, error } = await fromExt("club_members")
        .select(`${CLUB_MEMBER_COLUMNS}, fee_category:fee_category_id(id, name, annual_fee)`)
        .eq("user_id", user!.id)
        .eq("club_id", clubId!)
        .order("joined_at", { ascending: true })
        .limit(1);
      if (error) throw error;
      const mine = (data && data.length > 0 ? data[0] : null) as ClubMember | null;
      if (mine) {
        const priv = await fetchClubMemberPrivateFields(clubId!);
        const p = priv.get(mine.id);
        if (p) Object.assign(mine, { id_number: p.id_number ?? undefined, address: p.address ?? undefined });
      }
      return mine;
    },
    enabled: !!user && !!clubId,
  });
}

/** Get club members */
export function useClubMembers(clubId?: string) {
  return useQuery({
    queryKey: ["club-members", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_members")
        .select(`${CLUB_MEMBER_COLUMNS}, profiles:user_id(name, email, phone, avatar_url), fee_category:fee_category_id(id, name, annual_fee)`)
        .eq("club_id", clubId!)
        .order("role")
        .order("joined_at");
      if (error) throw error;
      const rows = (data || []) as ClubMember[];
      const priv = await fetchClubMemberPrivateFields(clubId!);
      if (priv.size) {
        for (const m of rows) {
          const p = priv.get(m.id);
          if (p) Object.assign(m, { id_number: p.id_number ?? undefined, address: p.address ?? undefined });
        }
      }
      return rows;
    },
    enabled: !!clubId,
  });
}

/** Get fee categories for a club */
export function useFeeCategories(clubId?: string) {
  return useQuery({
    queryKey: ["fee-categories", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("member_fee_categories")
        .select("*")
        .eq("club_id", clubId!)
        .order("sort_order");
      if (error) throw error;
      return (data || []) as MemberFeeCategory[];
    },
    enabled: !!clubId,
  });
}

/** Get league associations for a club */
export function useLeagueAssociations(clubId?: string) {
  return useQuery({
    queryKey: ["league-associations", clubId],
    queryFn: async () => {
      // Guard against auth race: if there's no active session, throw so
      // React Query keeps the last successful data instead of replacing it
      // with an empty array (RLS would otherwise filter everything out and
      // the UI would briefly show "no associations").
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        throw new Error("Auth not ready");
      }
      const { data, error } = await fromExt("league_associations").select("*").eq("club_id", clubId!);
      if (error) throw error;
      return (data || []) as LeagueAssociation[];
    },
    enabled: !!clubId,
    // Keep previous data visible during refetches (e.g. window focus) so
    // the list never blanks out momentarily.
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    retry: 2,
  });
}

/**
 * Get the current user's primary league registration.
 *
 * A member can be slotted into many leagues by an admin (pool/guest depth),
 * so we have to pick the *one* that represents their actual home team.
 *
 * Priority order:
 *  1. The registration whose `league_association_number` matches the
 *     member's permanent NSA/league number from `member_association_affiliations`.
 *     This is the league the admin actually placed the player's permanent
 *     number into (e.g. NSF7155 → Men's 6th League).
 *  2. Any registration where they are captain.
 *  3. The lowest player_rank registration with a number set.
 *  4. Anything with a number, then anything at all.
 */
export function useMyLeagueRegistration(clubMemberId?: string) {
  return useQuery({
    queryKey: ["my-league-registration", clubMemberId],
    queryFn: async () => {
      const [regsRes, affsRes] = await Promise.all([
        fromExt("member_league_registrations")
          .select("*, leagues:league_id(id, name, code, association_id)")
          .eq("club_member_id", clubMemberId!)
          .order("created_at", { ascending: true }),
        fromExt("member_association_affiliations")
          .select("association_id, league_association_number, active")
          .eq("club_member_id", clubMemberId!)
          .eq("active", true),
      ]);
      if (regsRes.error) throw regsRes.error;

      const rows = (regsRes.data || []) as Array<{
        id: string;
        club_member_id: string;
        league_id: string;
        league_association_number: string | null;
        ssa_number: string | null;
        is_captain: boolean;
        player_rank: number | null;
        leagues?: {
          id?: string | null;
          name?: string | null;
          code?: string | null;
          association_id?: string | null;
        } | null;
      }>;
      const affs = (affsRes.data || []) as Array<{
        association_id: string;
        league_association_number: string | null;
      }>;

      // Set of canonical (permanent) NSA numbers this member owns.
      const permanentNumbers = new Set(
        affs
          .map((a) => (a.league_association_number || "").trim().toUpperCase())
          .filter((n) => n.length > 0),
      );
      // Map association_id → canonical permanent number, for matching by association.
      const permanentNumberByAssoc: Record<string, string> = {};
      for (const a of affs) {
        const n = (a.league_association_number || "").trim().toUpperCase();
        if (n) permanentNumberByAssoc[a.association_id] = n;
      }

      const numberMatchesPermanent = (row: typeof rows[number]) => {
        const n = (row.league_association_number || "").trim().toUpperCase();
        if (!n) return false;
        if (permanentNumbers.has(n)) return true;
        const aid = row.leagues?.association_id;
        return !!aid && permanentNumberByAssoc[aid] === n;
      };

      const bestRow =
        // 1. Registration carrying the permanent NSA number AND captain
        rows.find((r) => numberMatchesPermanent(r) && r.is_captain) ||
        // 2. Any registration carrying the permanent NSA number, lowest rank first
        rows
          .filter(numberMatchesPermanent)
          .sort((a, b) => (a.player_rank ?? 99) - (b.player_rank ?? 99))[0] ||
        // 3. Captain row with any number
        rows.find((r) => r.is_captain && !!r.league_association_number?.trim()) ||
        // 4. Any row with a number, lowest rank
        rows
          .filter((r) => !!r.league_association_number?.trim())
          .sort((a, b) => (a.player_rank ?? 99) - (b.player_rank ?? 99))[0] ||
        rows[0] ||
        null;

      return bestRow
        ? {
            ...bestRow,
            association_id: bestRow.leagues?.association_id || null,
          }
        : null;
    },
    enabled: !!clubMemberId,
  });
}

/**
 * Get leagues for a club.
 *
 * Archived seasons are hidden by default so no day-to-day workflow picks them
 * up. Pass `{ includeArchived: true }` for historical/archive views — the query
 * itself always fetches everything, so both views share one cache entry.
 */
export function useLeagues(clubId?: string, opts?: { includeArchived?: boolean }) {
  const includeArchived = !!opts?.includeArchived;
  return useQuery({
    queryKey: ["leagues", clubId],
    queryFn: async () => {
      // Same auth-race guard as useLeagueAssociations: avoid wiping the
      // cached list when the session is briefly absent during a refresh.
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        throw new Error("Auth not ready");
      }
      const { data, error } = await fromExt("leagues").select("*").eq("club_id", clubId!);
      if (error) throw error;
      return (data || []) as League[];
    },
    select: (rows: League[]) => (includeArchived ? rows : filterActiveLeagues(rows)),
    enabled: !!clubId,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    retry: 2,
  });
}

/** Get national body fees for a club */
export function useNationalBodyFees(clubId?: string) {
  return useQuery({
    queryKey: ["national-body-fees", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("national_body_fees").select("*").eq("club_id", clubId!);
      if (error) throw error;
      if ((data || []).length) return (data || []) as NationalBodyFee[];
      // Prospective members have no membership row yet, so RLS hides these fees.
      // Fall back to the read-only RPC so joining/registration fees still show at signup.
      const { data: rpcData, error: rpcErr } = await (supabase.rpc as any)("get_club_join_fees", {
        _club_id: clubId!,
      });
      if (rpcErr) {
        console.warn("[useNationalBodyFees] join-fee fallback failed:", rpcErr);
        return [] as NationalBodyFee[];
      }
      return ((rpcData || []) as any[]).map((r) => ({
        ...r,
        due_month: r.fee_due_month,
      })) as NationalBodyFee[];
    },

    enabled: !!clubId,
  });
}

/** Get member league registrations */
export function useMemberLeagueRegistrations(clubMemberId?: string) {
  return useQuery({
    queryKey: ["member-league-registrations", clubMemberId],
    queryFn: async () => {
      const { data, error } = await fromExt("member_league_registrations")
        .select("*, leagues:league_id(name, code)")
        .eq("club_member_id", clubMemberId!);
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubMemberId,
  });
}

/** Register a new club (self-service) */
export function useCreateClub() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (club: Partial<Club>) => {
      // Create the club
      const { data: newClub, error } = await fromExt("clubs")
        .insert({ ...club, created_by: user!.id })
        .select()
        .single();
      if (error) throw error;
      // Add creator as captain
      const { error: memErr } = await fromExt("club_members").insert({
        club_id: newClub.id,
        user_id: user!.id,
        role: "admin",
      });
      if (memErr) throw memErr;

      // Send club registration confirmation email (fire-and-forget)
      const { data: profile } = await supabase
        .from("profiles")
        .select("name, email")
        .eq("id", user!.id)
        .single();

      if (profile?.email) {
        const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
        const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
        const fnUrl = `https://${projectId}.supabase.co/functions/v1/auth-email-hook?action=club-registered`;
        fetch(fnUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "apikey": anonKey },
          body: JSON.stringify({
            to: profile.email,
            name: profile.name || "",
            clubName: newClub.name || club.name || "Your Club",
            clubAdminUrl: `${window.location.origin}/club-admin`,
          }),
        }).catch((err) => console.warn("Club registration email failed:", err));
      }

      return newClub as Club;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-club"] }),
  });
}

/** Update club details */
export function useUpdateClub() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Club> & { id: string }) => {
      // Network blips (sleeping preview tab, flaky mobile data) surface as
      // "Failed to fetch"; retry once before bothering the user.
      const run = async () =>
        await fromExt("clubs").update(updates).eq("id", id).select().maybeSingle();
      let { data, error } = await run();
      if (error && /failed to fetch|network/i.test(error.message || "")) {
        await new Promise((r) => setTimeout(r, 700));
        ({ data, error } = await run());
      }
      if (error) {
        if (/failed to fetch|network/i.test(error.message || "")) {
          throw new Error("Could not reach the server — check your connection and try again.");
        }
        throw error;
      }
      if (!data) {
        throw new Error("You don't have permission to change club settings. Ask a club admin to grant you the 'club' permission.");
      }
      return data as Club;
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-club"] });
      qc.invalidateQueries({ queryKey: ["club-by-subdomain"] });
      qc.invalidateQueries({ queryKey: ["club-delegates"] });
      // Office-bearer changes also alter office-based permissions and committee views.
      for (const key of [
        "my-delegate-flag",
        "financial-admin-access",
        "can-manage-comms",
        "club-delegates-for-perms",
        "member-permission",
        "all-member-permissions",
        "perm-matrix",
        "afs-committee",
        "bar-is-treasurer",
      ]) qc.invalidateQueries({ queryKey: [key] });
      // The Club Admin screen reads its own copy of the club row; without this
      // the switches on that page snap back to the old value after a save.
      qc.invalidateQueries({ queryKey: ["admin-club"] });
    },
  });
}
