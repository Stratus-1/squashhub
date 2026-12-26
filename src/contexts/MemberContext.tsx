import { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from "react";
import { officeBearerRevision, holdsChairOffice } from "@/lib/chairman-permissions";
import { canInspectAnyMember, restoredMemberId } from "@/lib/member-view-selection";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";

export interface LinkedMember {
  id: string;
  name: string | null;
  email: string | null;
  club_member_number: string | null;
  gender: string | null;
  user_id: string | null;
  /** Club role (member, visitor, admin, captain); needed for member-only rules such as creating events. */
  role?: string | null;
  person_id?: string | null;
  is_non_playing?: boolean;
}

interface MemberContextType {
  /** Members sharing the current user's email (family accounts) */
  linkedMembers: LinkedMember[];
  /**
   * Profiles to offer in the "Switch Member" tabs: the viewed member's family (same login or same
   * email) while an admin views as someone outside their own family, otherwise `linkedMembers`.
   */
  switcherMembers: LinkedMember[];
  /** All club members (only populated for club admins) */
  allMembers: LinkedMember[];
  /** Whether user is club admin */
  isAdmin: boolean;
  /** The currently active/viewed member */
  activeMember: LinkedMember | null;
  /** The user_id to use for data queries — active member's user_id or auth user id */
  effectiveUserId: string | null;
  /** Whether viewing as another member (admin impersonation) */
  isViewingAs: boolean;
  /** Switch to a different member */
  switchMember: (memberId: string) => void;
  /** Reset back to own profile */
  resetToSelf: () => void;
  isLoading: boolean;
}

const MemberContext = createContext<MemberContextType>({
  linkedMembers: [],
  switcherMembers: [],
  allMembers: [],
  isAdmin: false,
  activeMember: null,
  effectiveUserId: null,
  isViewingAs: false,
  switchMember: () => {},
  resetToSelf: () => {},
  isLoading: false,
});

export function MemberProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { club: contextClub } = useClubContext();
  const { data: myClubData, isLoading: myClubLoading } = useMyClub();
  const club = contextClub || myClubData?.club || null;
  // Office-bearer saves can change member administration without changing the club id.
  // Prefer the signed-in club row because the public tenant projection may omit Vice Chairman.
  const officeRevision = officeBearerRevision(myClubData?.club || club);
  const [linkedMembers, setLinkedMembers] = useState<LinkedMember[]>([]);
  const [allMembers, setAllMembers] = useState<LinkedMember[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [selfMemberId, setSelfMemberId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Which user+club the member data was last loaded for. Until it matches,
  // permission-gated pages must wait instead of treating the user as having
  // no permissions (that bounced a Treasurer from an approval link to /dashboard).
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const currentKey = user?.id && club?.id ? `${user.id}:${club.id}` : null;
  // The member being inspected through the Members eye. Kept only in memory, so a
  // reload of the member data (e.g. the club reloading after the eye navigates home)
  // does not drop the inspection, while reopening the app still returns to self.
  const inspecting = useRef<{ key: string; memberId: string } | null>(null);

  useEffect(() => {
    if (!user?.id || !club?.id) {
      if (!user?.id) inspecting.current = null; // signing out ends any inspection
      setLinkedMembers([]);
      setAllMembers([]);
      setIsAdmin(false);
      setActiveMemberId(null);
      setSelfMemberId(null);
      return;
    }

    const fetchData = async () => {
      setIsLoading(true);
      try {
        const loadOwnMembers = async () =>
          fromExt("club_members")
            .select("id, name, email, club_member_number, gender, user_id, role, person_id, is_non_playing")
            .eq("club_id", club.id)
            .eq("user_id", user.id)
            .order("joined_at", { ascending: true });

        let { data: ownMembers, error: ownErr } = await loadOwnMembers();
        if (ownErr) throw ownErr;

        // Self-heal: a member who signs in on a fresh install with an account
        // that isn't linked yet (re-install, new device, address change) would
        // otherwise land with NO membership — losing their player identity and
        // every "this is my match" action (schedule / enter result).
        // If their verified email matches an unclaimed member row, claim it.
        if (!(ownMembers || []).length) {
          try {
            const { data: unclaimed } = await (supabase.rpc as any)("find_unclaimed_memberships");
            const mine = ((unclaimed || []) as any[]).filter((r) => r.club_id === club.id && r.match_reason === "email");
            // Never claim on name/phone alone or guess between family members
            // sharing an email. Those cases require an explicit choice.
            if (mine.length === 1 && mine[0]?.member_id) {
              await (supabase.rpc as any)("claim_unclaimed_membership", { _member_id: mine[0].member_id });
              const retry = await loadOwnMembers();
              if (!retry.error) ownMembers = retry.data;
            }
          } catch (e) {
            console.warn("[MemberContext] auto-claim skipped:", e);
          }
        }

        const myMembership = (ownMembers || [])[0] as any;

        // Captain is league-scoped only. Other officer positions follow their (revocable) permission
        // role; only the Chairman / Vice Chairman are treated as member admins here (see below).
        let adminRole = myMembership?.role === "admin";
        if (!adminRole) {
          // Platform super-admins have no membership row at the club, but must
          // still be able to view-as any member.
          const { data: isPlatform } = await (supabase.rpc as any)("is_platform_admin", { _user_id: user.id });
          if (isPlatform) adminRole = true;
        }
        if (!adminRole && myMembership) {
          // The Chairman / Vice Chairman has full member administration (view any member,
          // every status) even on a normal member record; finance stays view-only elsewhere.
          const { data: offices } = await fromExt("clubs")
            .select("chairman_member_id, vice_chairman_member_id").eq("id", club.id).maybeSingle();
          if (holdsChairOffice(((ownMembers || []) as any[]).map((m) => m.id), offices as any)) adminRole = true;
        }
        setIsAdmin(adminRole);

        // The Members eye is also available to view-only Members permission holders
        // (for example the Treasurer). This loads identities for inspection only;
        // isAdmin stays false and all server-side permissions remain unchanged.
        let membersView = false;
        if (!adminRole && myMembership) {
          const { data, error } = await (supabase.rpc as any)("has_club_permission", {
            _user_id: user.id,
            _club_id: club.id,
            _slug: "members.view",
          });
          if (error) console.warn("[MemberContext] Member inspection permission unavailable:", error.message);
          else membersView = data === true;
        }
        const mayInspectMembers = canInspectAnyMember(adminRole, membersView);

        let linked: LinkedMember[] = [];
        // Only aggregate email-matched (family) accounts when the current user
        // actually has their OWN membership row at this club. Otherwise (e.g.
        // a platform super-admin visiting a tenant they don't belong to) we
        // must NOT adopt some other member's identity just because the email
        // happens to match a row here.
        if (myMembership && user.email) {
          // Saved emails can differ in capitals (e.g. "Jannie.x@" vs "jannie.x@"),
          // so match case-insensitively; escape LIKE wildcards so "_" stays literal.
          const emailPattern = user.email.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
          const { data: emailMembers, error: emailErr } = await fromExt("club_members")
            .select("id, name, email, club_member_number, gender, user_id, role, person_id, is_non_playing")
            .eq("club_id", club.id)
            .ilike("email", emailPattern)
            .order("joined_at", { ascending: true });
          if (emailErr) throw emailErr;
          linked = (emailMembers || []) as LinkedMember[];
        }

        // Every member row already linked to this login is a family member too,
        // whatever email is saved on it.
        if (myMembership) {
          const own = (ownMembers || []) as LinkedMember[];
          const extra = own.filter((m) => !linked.find((l) => l.id === m.id));
          linked = [...extra, ...linked];
        }
        setLinkedMembers(linked);

        let all: LinkedMember[] | null = null;
        if (mayInspectMembers) {
          const { data: allRows, error: allErr } = await fromExt("club_members")
            .select("id, name, email, club_member_number, gender, user_id, role, person_id, is_non_playing")
            .eq("club_id", club.id)
            .order("name", { ascending: true });
          if (allErr) throw allErr;
          all = (allRows || []) as LinkedMember[];
          setAllMembers(all);
        } else {
          setAllMembers([]);
        }

        const stored = localStorage.getItem(`active_member_${club.id}_${user.id}`);
        const selfId = myMembership?.id || linked[0]?.id || null;
        setSelfMemberId(selfId);

        // Admin inspection is temporary, not a family-profile preference.
        // Discard legacy saved view-as IDs so reopening/signing in returns to self.
        const restored = restoredMemberId(stored, selfId, linked);
        if (stored && restored !== stored) localStorage.removeItem(`active_member_${club.id}_${user.id}`);
        const kept = inspecting.current;
        const keepInspecting = !!kept && kept.key === `${user.id}:${club.id}` && mayInspectMembers
          && ((all || []) as LinkedMember[]).some((m) => m.id === kept.memberId);
        if (kept && !keepInspecting && kept.key === `${user.id}:${club.id}`) inspecting.current = null;
        setActiveMemberId(keepInspecting ? kept!.memberId : restored);
        return true;
      } catch (e) {
        console.warn("[MemberContext] Failed to fetch members:", e);
        return false;
      } finally {
        setIsLoading(false);
        setLoadedKey(`${user.id}:${club.id}`);
      }
    };

    // A single dropped/slow request used to leave the user as "Unknown member"
    // with no members or account data until a manual reload. Retry with backoff.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async (attempt: number) => {
      const ok = await fetchData();
      if (!ok && !cancelled && attempt < 6) {
        timer = setTimeout(() => run(attempt + 1), Math.min(2000 * 2 ** attempt, 30000));
      }
    };
    run(0);
    const onOnline = () => { if (!cancelled) run(5); };
    window.addEventListener("online", onOnline);
    return () => { cancelled = true; if (timer) clearTimeout(timer); window.removeEventListener("online", onOnline); };
  }, [user?.id, user?.email, club?.id, officeRevision]);

  const switchMember = useCallback((memberId: string) => {
    setActiveMemberId(memberId);
    if (club?.id && user?.id) {
      const key = `active_member_${club.id}_${user.id}`;
      const own = linkedMembers.some((m) => m.id === memberId);
      if (own) localStorage.setItem(key, memberId);
      else localStorage.removeItem(key);
      inspecting.current = own ? null : { key: `${user.id}:${club.id}`, memberId };
    }
  }, [club?.id, user?.id, linkedMembers]);

  const resetToSelf = useCallback(() => {
    inspecting.current = null;
    setActiveMemberId(selfMemberId);
    if (club?.id && user?.id) {
      localStorage.removeItem(`active_member_${club.id}_${user.id}`);
    }
  }, [selfMemberId, club?.id, user?.id]);

  const activeMember = [...linkedMembers, ...allMembers].find((m) => m.id === activeMemberId) || null;
  const isViewingAs = !!activeMemberId && activeMemberId !== selfMemberId;
  const effectiveUserId = activeMember?.user_id || user?.id || null;
  const switcherMembers = familyOf(activeMember, linkedMembers, allMembers);

  return (
    <MemberContext.Provider value={{
      linkedMembers,
      switcherMembers,
      allMembers,
      isAdmin,
      activeMember,
      effectiveUserId,
      isViewingAs,
      switchMember,
      resetToSelf,
      isLoading: isLoading || (!!user?.id && (currentKey ? loadedKey !== currentKey : (!contextClub && myClubLoading))),
    }}>
      {children}
    </MemberContext.Provider>
  );
}

/**
 * Family of the active profile for the switcher. When an admin views as a member who is not in their own
 * family, the tabs follow the viewed member: everyone at the club on the same login or the same email
 * (case-insensitive) — the same tabs that member sees. Display only; never grants access.
 */
export function familyOf(active: LinkedMember | null, linked: LinkedMember[], all: LinkedMember[]): LinkedMember[] {
  if (!active || linked.some((m) => m.id === active.id)) return linked;
  const email = (active.email || "").trim().toLowerCase();
  const family = all.filter((m) =>
    m.id === active.id
    || (!!active.user_id && m.user_id === active.user_id)
    || (!!email && (m.email || "").trim().toLowerCase() === email),
  );
  return family.length ? family : [active];
}

export function useMemberContext() {
  return useContext(MemberContext);
}
