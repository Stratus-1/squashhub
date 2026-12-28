import { Toaster } from "@/components/ui/sonner";
import { useMyClub } from "@/hooks/use-club";
import { isRiversideMemberPilot } from "@/lib/member-pilot";

/** Short messages such as "Court booked!": in the member look for clubs (index.css), unchanged for associations. */
export function Messages() {
  const { data } = useMyClub();
  return isRiversideMemberPilot(data?.club) ? <Toaster className="toaster group member-pilot" position="bottom-center" /> : <Toaster />;
}
