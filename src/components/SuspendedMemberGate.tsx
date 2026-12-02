import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AlertOctagon, CreditCard, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useIsClubAdmin } from "@/hooks/use-club";
import { isAllowedWhileSuspended } from "@/lib/suspended-access";
import { useAuth } from "@/contexts/AuthContext";

/**
 * A member suspended by their club keeps only their account and paying it.
 * Server rules already refuse bookings, doors and lights; this hides the rest
 * of the app. Administrators (and admins viewing as a member) are not gated.
 */
export function SuspendedMemberGate({ pathname, signedIn, children }: { pathname: string; signedIn: boolean; children: ReactNode }) {
  const gate = useMemberAccessGate();
  const isClubAdmin = useIsClubAdmin();
  const navigate = useNavigate();
  const { signOut } = useAuth();

  if (!signedIn || isClubAdmin || !gate.committeeSuspended || isAllowedWhileSuspended(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Card className="border-destructive/50 bg-destructive/10 p-5 text-center space-y-3">
        <AlertOctagon className="mx-auto h-8 w-8 text-destructive" />
        <h1 className="text-lg font-semibold">Membership suspended</h1>
        {gate.reason && <p className="text-sm text-muted-foreground">{gate.reason}</p>}
        <p className="text-sm">
          Court bookings and other club features are not available while your membership is suspended.
          You can still view and pay your account. Please contact the club committee to be reinstated.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <Button onClick={() => navigate("/my-account")} className="gap-1.5">
            <CreditCard className="h-4 w-4" /> View and pay my account
          </Button>
          <Button variant="outline" onClick={() => signOut()} className="gap-1.5">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </Card>
    </div>
  );
}
