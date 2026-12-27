import { useMemberContext } from "@/contexts/MemberContext";
import { TournamentInviteActions } from "@/components/TournamentInviteActions";
import { useTournamentInvites } from "@/hooks/use-tournament-invites";

/**
 * Surfaces pending tournament invites on the dashboard, similar to the
 * league availability card. Shows any tournament where one of the user's
 * linked members has an invite that hasn't been accepted, declined, paid
 * or cancelled yet.
 */
export function DashboardTournamentInvitesCard({ acceptedOnly }: { /** The member design asks the question itself, in MemberInvitePopup: this leaves what still has to be paid. */ acceptedOnly?: boolean }) {
  const { linkedMembers, activeMember } = useMemberContext();
  // Shared family login: only the selected profile's own invitations show.
  const memberIds = activeMember?.id ? [activeMember.id] : linkedMembers.map((m) => m.id).filter(Boolean);

  const { data = [] } = useTournamentInvites(memberIds);
  const pending = acceptedOnly ? data.filter((r) => r.confirmed_at) : data;

  if (!pending.length) return null;

  return (
    <div className="space-y-2">
      {pending.map((r) => (
        <TournamentInviteActions
          key={r.id}
          champId={r.champ_id}
          registrationId={r.id}
        />
      ))}
    </div>
  );
}
