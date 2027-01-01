import { useState, type ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { MemberBookingSheet, type BookingDraft } from "@/components/MemberBookingSheet";
import { bookingLightSplitForPartner } from "@/lib/bookings/booking-presentation";

const state = vi.hoisted(() => ({ games: [] as unknown[] }));
vi.mock("@/integrations/supabase/client", () => {
  const query: object = new Proxy({}, { get: (_, name) => name === "then" ? (ok: (value: unknown) => void) => Promise.resolve({ data: state.games, error: null }).then(ok) : () => query });
  return { supabase: { from: () => query } };
});

// The searchable list needs both, and the test browser has neither.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = () => {};

const players = [["alex", "Alex Example"], ["robin", "Robin Reserve"], ["kim", "Kim Parent"]].map(([id, name]) => ({ id, memberId: `m-${id}`, name, rank: null }));
const book = vi.fn(), close = vi.fn();
let draft: BookingDraft;
type Props = Partial<ComponentProps<typeof MemberBookingSheet>>;
function Form(props: Props) {
  const [now, setNow] = useState<BookingDraft>({ courtId: 4, time: "18:00", opponentId: "", guestName: "", playerMode: "member", isFriendly: true, duration: 30, lightsOn: true, lightFeeSplit: "shared" });
  draft = now;
  return <MemberBookingSheet draft={now} change={(part) => setNow((all) => ({ ...all, ...part }))} close={close} book={book} title="Tomorrow, 18:00" court="Court 4" until="18:30" peak={false} started={false}
    lengths={[30, 60]} memberId="me" players={players} visitors={[{ id: "v", name: "Vic Visitor", home_club_name: "Other Club" }]} showVisitorClub needsPartner={false}
    split={bookingLightSplitForPartner(now.playerMode, now.opponentId, now.lightFeeSplit)} lightFee={20 * now.duration / 30} visitorFee={50} visitorPrepay={false} money={(amount) => `R${amount}`} {...props} />;
}
const show = async (props: Props = {}) => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Form {...props} /></QueryClientProvider>);
  await act(async () => { await new Promise((done) => setTimeout(done, 10)); });
};
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Book Court 4" }));

beforeEach(() => { state.games = []; book.mockReset(); close.mockReset(); });

it("books at once without a partner, and doubles the lights for a longer game", async () => {
  await show();
  expect(radio("Decide later")).toBeChecked();
  expect(screen.getByText("Lights: about R20")).toBeInTheDocument();
  fireEvent.click(radio("60 min"));
  expect(screen.getByText("Lights: about R40")).toBeInTheDocument();
  save();
  expect(book).toHaveBeenCalledTimes(1);
  expect(draft).toMatchObject({ duration: 60, opponentId: "", playerMode: "member" });
});

it("offers the last partners in one tap, and shares the lights unless you pay", async () => {
  state.games = [{ club_member_id: "me", opponent_member_id: "m-robin" }, { club_member_id: "m-alex", opponent_member_id: "me" }, { club_member_id: "me", opponent_member_id: "m-robin" }, { club_member_id: "me", opponent_member_id: "gone" }];
  await show();
  fireEvent.click(await screen.findByRole("radio", { name: "Robin Reserve" }));
  expect(draft.opponentId).toBe("robin");
  expect(radio("Alex Example")).not.toBeChecked();
  expect(screen.getByText("Lights: about R10")).toBeInTheDocument();
  fireEvent.click(radio("I’ll pay"));
  expect(draft.lightFeeSplit).toBe("booker");
  expect(screen.getByText("Lights: about R20")).toBeInTheDocument();
});

it("finds any member by surname, and does not book before one is chosen", async () => {
  await show();
  fireEvent.click(radio("A member"));
  save();
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a member from the list.");
  expect(book).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("combobox", { name: "Search booking partner" }), { target: { value: "parent" } });
  await waitFor(() => expect(screen.queryByText("Alex Example")).toBeNull());
  fireEvent.click(screen.getByText("Kim Parent"));
  expect(radio("Kim Parent")).toBeChecked();
  save();
  expect(draft.opponentId).toBe("kim");
  expect(book).toHaveBeenCalledTimes(1);
});

it("needs a visitor's name, says the fee, and drops the partner chosen before", async () => {
  state.games = [{ club_member_id: "me", opponent_member_id: "m-robin" }];
  await show();
  fireEvent.click(await screen.findByRole("radio", { name: "Robin Reserve" }));
  fireEvent.click(radio("Visitor"));
  expect(draft).toMatchObject({ playerMode: "visitor", opponentId: "" });
  expect(screen.queryByText("Who pays for the lights?")).toBeNull();
  expect(screen.getByText(/Visitors cost R50/)).toBeInTheDocument();
  save();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter the visitor’s name.");
  fireEvent.click(screen.getByText("Vic Visitor (Other Club)"));
  expect(draft.guestName).toBe("Vic Visitor (Other Club)");
  fireEvent.change(screen.getByRole("combobox", { name: "Visitor’s name" }), { target: { value: "Someone New" } });
  save();
  expect(draft.guestName).toBe("Someone New");
  expect(book).toHaveBeenCalledTimes(1);
});

it("asks for a name where the club wants one for every booking", async () => {
  await show({ needsPartner: true });
  expect(screen.queryByRole("radio", { name: "Decide later" })).toBeNull();
  save();
  expect(screen.getByRole("alert")).toHaveTextContent("Choose who you are playing.");
  expect(book).not.toHaveBeenCalled();
});

it("says why a longer game does not fit, and about another game at the same time", async () => {
  await show({ longer: "next slot taken", clash: "You already play on Court 1 at 18:00." });
  expect(radio("60 min (next slot taken)")).toBeDisabled();
  expect(screen.getByText("You already play on Court 1 at 18:00.")).toBeInTheDocument();
  save();
  expect(book).toHaveBeenCalledTimes(1);
});

it("books for someone else, only for those who may", async () => {
  await show();
  expect(screen.queryByText(/Booking for/)).toBeNull();
  await show({ bookFor: { self: "Myself", options: players } });
  fireEvent.click(screen.getByRole("button", { name: "Choose member to book for" }));
  fireEvent.click(screen.getByText("Robin Reserve"));
  expect(draft.bookForId).toBe("robin");
});

it("can't be sent twice or closed while it saves", async () => {
  await show({ busy: "Booking…" });
  expect(screen.getByRole("button", { name: "Booking…" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(close).not.toHaveBeenCalled();
});

it("keeps the length of a booking that is moved, also one the club does not offer", async () => {
  await show({ lengths: [45] });
  expect(radio("30 min")).toBeChecked();
  fireEvent.click(radio("45 min"));
  fireEvent.click(radio("30 min"));
  expect(draft.duration).toBe(30);
});

it("says how the messages go without opening them, and what they cost", async () => {
  const options = { confirmation: ["inapp" as const], reminder: [], confirmationEnabled: true, reminderEnabled: true, hours: 2, smsEnabled: true, whatsappEnabled: false, smsPayer: "member" as const, whatsappPayer: "member" as const, smsRate: 0.6, whatsappRate: 0, currency: "ZAR" };
  await show({ messages: { options, value: { confirmation: ["inapp", "sms"], reminder: [] }, onChange: () => {} } });
  expect(screen.getByText("Confirmation: In-app and SMS. Reminder: none")).toBeInTheDocument();
  expect(screen.getByText("R0.6")).toBeInTheDocument();
});

it("shows the whole amount until the partner agreed to pay half", async () => {
  await show({ asks: { always: false } });
  expect(screen.queryByText(/We ask/)).toBeNull(); // nobody chosen yet
  fireEvent.click(radio("A member"));
  fireEvent.click(await screen.findByText("Alex Example"));
  expect(screen.getByText("We ask Alex Example, unless they always share with you. They pay nothing without a yes.")).toBeVisible();
  expect(screen.getByText(/until Alex Example agrees to pay half, then R10/)).toHaveTextContent("Lights: about R20 from your account");
  fireEvent.click(radio("I’ll pay"));
  expect(screen.queryByText(/We ask/)).toBeNull();
});

it("shows half at once when both players use one login", async () => {
  await show({ asks: { always: true } });
  fireEvent.click(radio("A member"));
  fireEvent.click(await screen.findByText("Alex Example"));
  expect(screen.getByText("Alex Example always shares with you.")).toBeVisible();
  expect(screen.getByText(/You only pay for the minutes used/)).toHaveTextContent("Lights: about R10 from your account. You only pay");
});
