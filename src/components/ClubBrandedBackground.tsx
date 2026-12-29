import { useMyClub } from "@/hooks/use-club";
import { isAdminPage } from "@/lib/member-frame";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { useLocation } from "react-router-dom";

/**
 * Renders the club logo as a subtle watermark background.
 * Place inside a relative-positioned container.
 */
export function ClubBrandedBackground() {
  const { data: clubData } = useMyClub();
  const { pathname } = useLocation();
  const logoUrl = clubData?.club?.logo_url;

  // The member design has the logo in its top bar; behind text it only makes that harder to read.
  if (!logoUrl || (isRiversideMemberPilot(clubData?.club) && !isAdminPage(pathname))) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <img
        src={logoUrl}
        alt=""
        className="w-[420px] h-[420px] object-contain opacity-[0.03] dark:opacity-[0.05] select-none"
        draggable={false}
      />
    </div>
  );
}
