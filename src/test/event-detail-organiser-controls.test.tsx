import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ userId: "organiser", isAdmin: false }));
const event = {
  id: "social", club_id: "host", created_by: "organiser", title: "Thursday Social",
  status: "active", recurrence: "weekly", num_instances: 4, start_date: "2030-01-03",
  start_time: "18:00:00", end_time: "19:00:00", event_type: "social",
  club_event_courts: [], invite_scope: "selected", allow_self_join: false,
};
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: state.userId } }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: { id: "host", lights_integration_enabled: true } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({
  activeMember: { id: "member", club_id: "host", role: "member" }, isAdmin: state.isAdmin, linkedMembers: [],
}) }));
vi.mock("@/hooks/use-club", () => ({ useIsClubAdmin: () => false }));
vi.mock("@/hooks/use-club-permissions", () => ({ useHasPermission: () => false }));
vi.mock("@/hooks/use-whatsapp-enabled", () => ({ useWhatsAppEnabled: () => false }));
vi.mock("@/components/EventGuests", () => ({ EventGuestPicker: () => null, loadEventGuests: vi.fn(), syncEventGuests: vi.fn() }));
vi.mock("@/components/EventLightsAttendance", () => ({ EventLightsAttendancePrompt: () => null }));
vi.mock("@/components/PlayerEventInvitations", () => ({ PlayerEventInvitations: () => null }));
vi.mock("@/components/EventCourtReleaseDialog", () => ({ EventCourtReleaseDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "club-events" ? [event]
      : queryKey[0] === "event-court-slot-settings" ? { booking_slot_minutes: 60, booking_open_time: "08:00", booking_last_slot_time: "21:00" }
      : queryKey[0] === "club-event-rsvps-data" ? { counts: {}, confirmedNames: {}, declinedNames: {}, inviteeNames: {}, invitations: [] }
      : ["club-event-my-rsvps", "club-event-next-dates", "club-event-booking-coverage"].includes(queryKey[0]) ? {} : [],
    isLoading: false, isSuccess: true,
  }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

import { CreateClubEvent } from "@/components/CreateClubEvent";

const controls = ["Skip a date", "Change courts for one date", "Pause this event", "Re-send invitation with the current date and time", "Delete event"];
const show = (opened?: typeof event) => render(<MemoryRouter><CreateClubEvent editEvent={opened} /></MemoryRouter>);
beforeEach(() => { cleanup(); state.userId = "organiser"; state.isAdmin = false; });

describe("organiser controls from event detail and Events", () => {
  it("shows the same existing organiser actions through either entry point", () => {
    show();
    for (const name of controls) expect(screen.getByRole("button", { name })).toBeTruthy();
    cleanup();
    show(event);
    for (const name of controls) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit event" })).toBeTruthy();
  });
  it("does not give an invited ordinary member organiser actions", () => {
    state.userId = "invitee";
    show(event);
    for (const name of controls) expect(screen.queryByRole("button", { name })).toBeNull();
  });
  it("does not apply the current club's admin rights to another club's event", () => {
    state.userId = "admin"; state.isAdmin = true;
    show({ ...event, club_id: "other-club" });
    for (const name of controls) expect(screen.queryByRole("button", { name })).toBeNull();
  });
  it("shows Resume instead of Pause for an opened paused event", () => {
    show({ ...event, status: "paused" });
    expect(screen.getByRole("button", { name: "Resume this event" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause this event" })).toBeNull();
  });
});