import { useEffect } from "react";
import { toast } from "sonner";

/** Clubs that must not see the family-linking notice. */
const EXCLUDED = ["uitsig"];

export function isFamilyNoticeExcluded(club?: { name?: string | null; subdomain?: string | null; tenant_type?: string | null } | null) {
  // Family packages are a club feature: never shown for associations, zones or provincial bodies.
  if (club?.tenant_type === "association") return true;
  const hay = `${club?.subdomain ?? ""} ${club?.name ?? ""}`.toLowerCase();
  return EXCLUDED.some((k) => hay.includes(k));
}

/** Once-off, dismissible family-package notice per club per device. Display only. */
export function useFamilyLinkNotice(
  club: { id?: string | null; name?: string | null; subdomain?: string | null; tenant_type?: string | null } | null | undefined,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled || !club?.id || isFamilyNoticeExcluded(club)) return;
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
  }, [enabled, club?.id, club?.name, club?.subdomain, club?.tenant_type]);
}
