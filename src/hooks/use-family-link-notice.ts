import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";

/** Clubs that must not see the family-linking notice. */
const EXCLUDED = ["uitsig"];

export function isFamilyNoticeExcluded(club?: { name?: string | null; subdomain?: string | null; tenant_type?: string | null } | null) {
  // Family packages are a club feature: never shown for associations, zones or provincial bodies.
  if (club?.tenant_type === "association") return true;
  const hay = `${club?.subdomain ?? ""} ${club?.name ?? ""}`.toLowerCase();
  return EXCLUDED.some((k) => hay.includes(k));
}

/** The notice is only for clubs that offer an active family option in their fee categories. */
export function shouldShowFamilyNotice(
  club: Parameters<typeof isFamilyNoticeExcluded>[0],
  hasFamilyOption: boolean,
) {
  return hasFamilyOption && !isFamilyNoticeExcluded(club);
}

/** Once-off, dismissible family-package notice per club per device. Display only. */
export function useFamilyLinkNotice(
  club: { id?: string | null; name?: string | null; subdomain?: string | null; tenant_type?: string | null } | null | undefined,
  enabled: boolean,
) {
  const wanted = enabled && !!club?.id && !isFamilyNoticeExcluded(club);
  const { data: hasFamilyOption = false } = useQuery({
    queryKey: ["family-notice-option", club?.id],
    enabled: wanted,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await fromExt("member_fee_categories")
        .select("id")
        .eq("club_id", club!.id)
        .eq("family_role", "primary")
        .eq("active", true)
        .limit(1);
      if (error) return false; // fail closed: no tip when the fee setup can't be read
      return (data || []).length > 0;
    },
  });
  useEffect(() => {
    if (!enabled || !club?.id || !shouldShowFamilyNotice(club, hasFamilyOption)) return;
    const key = `sh.family-notice.${club.id}`;
    try { if (localStorage.getItem(key)) return; } catch { return; }
    const t = setTimeout(() => {
      toast("Family package?", {
        id: key,
        duration: Infinity,
        closeButton: true,
        description:
          "The main member can go to My Account → My family → Add family member. Not registered yet? Choose New person. Already a member? Choose Existing member and add them to the family package.",
        onDismiss: () => { try { localStorage.setItem(key, "1"); } catch { /* ignore */ } },
        action: { label: "Got it", onClick: () => { try { localStorage.setItem(key, "1"); } catch { /* ignore */ } } },
      });
    }, 1500);
    // Leaving the club's home page (or switching to a body) takes the notice away with it.
    return () => { clearTimeout(t); toast.dismiss(key); };
  }, [enabled, club?.id, club?.name, club?.subdomain, club?.tenant_type, hasFamilyOption]);
}
