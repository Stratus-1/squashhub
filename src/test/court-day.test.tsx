import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemberCourtsGrid, MemberCourtsTop, playsIn, minutesInto } from "@/components/MemberCourtsDay";
import { champsGridLayout } from "@/lib/booking-grid";
import { bookingGridLabel, countFree, courtDay, isFreeTournamentBlock } from "@/lib/bookings/court-day";

vi.mock("@/integrations/supabase/client", () => {
  const query: any = new Proxy({}, { get: (_, key) => (key === "then" ? (done: any) => done({ data: [], error: null }) : () => query) });
  return { supabase: { from: () => query } };
});

const times = ["17:00", "17:30", "18:00", "18:30", "19:00"];
const plain = champsGridLayout(times, 30, [], 0);
const book = (id: string, court_id: number, start: string, end: string, more = {}) =>
  ({ id, court_id, date: "2026-12-23", start_time: `${start}:00`, end_time: `${end}:00`, club_member_id: "x", player_name: "Anna Smith", ...more });

describe("one day of courts", () => {
  it("distinguishes explicit free tournament blocks from member and ordinary bookings", () => {
    const hold = { id: "hold", court_id: 1, start_time: "18:00:00", end_time: "18:30:00", external_booker_name: "Club Championships — CSIR", external_id: "sbs:p:player-block:2027-01-15:1:18:00:00", source: "club_event" };
    expect(isFreeTournamentBlock(hold)).toBe(true);
    expect(bookingGridLabel(hold).event).toBe("Free CSIR slot");
    expect(bookingGridLabel({ ...hold, external_booker_name: "Club Championships — Club Champs 2027" }).event).toBe("Free Club Champs 2027 slot");
    expect(bookingGridLabel({ ...hold, external_booker_name: "Club Championships" }).event).toBe("Free tournament slot");
    expect(isFreeTournamentBlock({ ...hold, club_member_id: "player" })).toBe(false);
    expect(isFreeTournamentBlock({ ...hold, external_id: "legacy" })).toBe(false);
    expect(isFreeTournamentBlock({ ...hold, is_champ: true })).toBe(false);
    expect(isFreeTournamentBlock({ ...hold, external_id: `${hold.external_id}:40` })).toBe(false);
    const onBooking = vi.fn();
    render(<MemberCourtsGrid day={new Date(2027, 0, 15)} club={{}} courts={[{ id: 1, name: "Court 1" }]} courtDays={courtDay(plain, [1], [hold])} rows={times} slotMinutes={30} watches={[]} onFree={vi.fn()} onBooking={onBooking} describe={() => "Free tournament slot"} />);
    const button = screen.getByRole("button", { name: /Court 1, 18:00 to 18:30, Free CSIR slot/ });
    expect(button).toHaveAttribute("data-member-day-slot", "free");
    expect(screen.getByText("Free CSIR slot")).toBeVisible();
    expect(screen.getByText("No light fee · Tap to book your match")).toBeVisible();
    fireEvent.click(button);
    expect(onBooking).toHaveBeenCalledWith(hold);
  });
  it("draws a long game once, and keeps every other time free", () => {
    const [one, two] = courtDay(plain, [1, 2], [book("a", 1, "17:30", "18:59")]);
    expect(one.taken.map(({ booking, start, end, lanes }) => [booking.id, start, end, lanes])).toEqual([["a", 1050, 1139, 1]]);
    expect(one.free.map((slot) => slot.time)).toEqual(["17:00", "19:00"]);
    expect(two.free).toHaveLength(5);
  });
  it("puts bookings that overlap beside each other, so none is hidden", () => {
    const [court] = courtDay(plain, [1], [book("a", 1, "17:00", "18:00"), book("b", 1, "17:30", "18:30")]);
    expect(court.taken.map(({ booking, lane, lanes }) => [booking.id, lane, lanes])).toEqual([["a", 0, 2], ["b", 1, 2]]);
  });
  it("keeps chained overlaps apart, reusing a lane only after its game ends", () => {
    const [court] = courtDay(plain, [1], [book("a", 1, "17:00", "18:00"), book("b", 1, "17:30", "18:30"), book("c", 1, "18:00", "19:00")]);
    expect(court.taken.map(({ booking, lane, lanes }) => [booking.id, lane, lanes])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 0, 2]]);
  });
  it("shows a championship hold only where no game has taken its place", () => {
    const [court] = courtDay(plain, [1], [book("hold", 1, "17:00", "19:00", { guest_name: "Club Championships" }), book("game", 1, "17:30", "18:00", { is_champ: true })]);
    expect(court.taken.map(({ booking, start, end, lanes }) => [booking.id, start, end, lanes])).toEqual([["hold", 1020, 1050, 1], ["game", 1050, 1080, 1], ["hold", 1080, 1140, 1]]);
  });
  it("follows a championship's own match length", () => {
    const span = { court_id: 1, start_time: "18:00", end_time: "19:10" };
    const [court, other] = courtDay(champsGridLayout(times, 30, [span], 35), [1, 2], [book("game", 1, "18:00", "18:35", { is_champ: true })]);
    expect(court.free.map((slot) => [slot.time, slot.end - slot.start])).toEqual([["17:00", 30], ["17:30", 30], ["18:35", 35]]);
    expect(other.free.map((slot) => slot.time)).toEqual(times);
  });
  it("frees the rest of the time that is on once its game was ended, from where that game stopped", () => {
    const ended = book("a", 1, "18:00", "18:12"), now = 18 * 60 + 14;
    const day = (bookings: Parameters<typeof courtDay>[2], at?: number) => courtDay(plain, [1], bookings, at)[0];
    expect(day([ended], now).free.find((slot) => slot.time === "18:00")).toEqual({ time: "18:00", start: 1080, end: 1110, from: 1092 });
    expect(day([ended], now).taken).toEqual([]);
    // Taken again: the new game has the whole height, and no strip of the old one stays.
    expect(day([ended, book("b", 1, "18:12", "18:30")], now).taken.map(({ booking, start, drawn }) => [booking.id, start, drawn])).toEqual([["b", 1092, [1080, 1110]]]);
    // Still on by this clock, a tournament game, or a place where the rest can't be booked: the time stays taken.
    for (const [booking, at] of [[ended, 18 * 60 + 11], [{ ...ended, is_champ: true }, now], [ended, undefined]] as const) {
      expect(day([booking], at).free.some((slot) => slot.time === "18:00")).toBe(false);
      expect(day([booking], at).taken[0].drawn).toEqual([1080, 1110]);
    }
  });
  it("keeps the time before in a longer game that was ended", () => {
    const [court] = courtDay(plain, [1], [book("a", 1, "17:30", "18:12")], 18 * 60 + 14);
    expect(court.taken.map(({ start, end, drawn }) => [start, end, drawn])).toEqual([[1050, 1080, [1050, 1080]]]);
    expect(court.free.find((slot) => slot.from)).toMatchObject({ time: "18:00", from: 1092 });
  });
  it("keeps every game of a time that has passed, sharing its height so each can be read", () => {
    const [court] = courtDay(plain, [1], [book("a", 1, "18:00", "18:12"), book("b", 1, "18:12", "18:30"), book("c", 1, "18:30", "19:00")], 19 * 60 + 5);
    expect(court.taken.map(({ booking, drawn }) => [booking.id, drawn])).toEqual([["a", [1080, 1095]], ["b", [1095, 1110]], ["c", [1110, 1140]]]);
  });
  it("reads the club's clock, not the one of the device", () => {
    const now = new Date("2026-12-23T16:20:00Z");
    expect([22, 23, 24].map((day) => minutesInto(new Date(2026, 11, day), now))).toEqual([Infinity, 18 * 60 + 20, -1]);
  });
  it("counts what is free over all courts", () => {
    expect(countFree([book("a", 1, "17:00", "18:00")], [1, 2], times, 30)).toBe(8);
  });
  it("names a league night, an event and a game", () => {
    expect(bookingGridLabel({ guest_name: "2nd League round 3 - A vs B", player_name: "x" }).event).toBe("2nd League R3 · A vs B");
    expect(bookingGridLabel({ source: "club_event", guest_name: "Club — Social" }).isEvent).toBe(true);
    expect(bookingGridLabel({ player_name: "Anna", opponent_name: "Ben" })).toEqual({ isEvent: false, event: null, player: "Anna", opponent: "Ben" });
    expect(bookingGridLabel(undefined).isEvent).toBe(false);
  });
  it("keeps the existing Courts ownership rule for event-linked bookings", () => {
    expect(playsIn(book("event", 1, "17:00", "18:00", { event_id: "e1", source: "squashhub" }), "x")).toBe(true);
    expect(playsIn(book("club", 1, "17:00", "18:00", { event_id: "e1", source: "club_event" }), "x")).toBe(false);
  });
});

describe("the Courts day in the member design", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-23T15:40:00Z")); /* 17:40 at the club */ });
  afterEach(() => vi.useRealTimers());
  const courts = [{ id: 1, name: "Court 1" }, { id: 2, name: "Court 2" }];
  const bookings = [
    book("own", 1, "18:00", "18:30", { club_member_id: "z", player_name: "Ben Jones", opponent_member_id: "me", opponent_name: "Me Myself" }),
    book("gone", 2, "17:00", "17:30"),
    book("shut", 2, "18:30", "19:30", { booking_type: "ops", ops_purpose: "maintenance" }),
  ];
  const draw = (list = bookings, extra: any = {}) => {
    const onFree = vi.fn(), onBooking = vi.fn(), onDay = vi.fn();
    const shared = { day: new Date(), club: { id: "c" }, courts, courtDays: courtDay(plain, [1, 2], list), memberId: "me", onFree, onBooking };
    render(<QueryClientProvider client={new QueryClient()}>
      <MemberCourtsTop {...shared} onDay={onDay} daysAhead={7} canGoOn times={times} slotMinutes={30} loading={false} bookable champsDays={[]} {...extra} />
      <MemberCourtsGrid {...shared} rows={times} slotMinutes={30} watches={[{ court_id: 2, start_time: "18:30", end_time: "19:30", waiting: 2, mine: false }]} describe={() => ""} {...extra} />
    </QueryClientProvider>);
    return { onFree, onBooking, onDay };
  };

  it("calls nothing free when the day can't be fetched, also without the courts, and tries again", () => {
    const onRetry = vi.fn();
    draw(undefined, { courts: [], onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("We can’t get the bookings now");
    expect(screen.queryByText(/free/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("starts at the time being played now, and shows the rest of today when asked", () => {
    const { onFree, onBooking } = draw();
    expect(screen.queryByRole("button", { name: /^Court 1, 17:00/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Court 1, 17:30, free/ }));
    expect(onFree).toHaveBeenCalledWith(1, "17:30");
    expect(screen.queryByRole("button", { name: /^Court 2, 17:00 to 17:30/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show earlier today" }));
    fireEvent.click(screen.getByRole("button", { name: /^Court 2, 17:00 to 17:30, Anna Smith/ }));
    expect(onBooking).toHaveBeenCalledWith(bookings[1]);
    // A time that is over can be looked at, never booked.
    expect(screen.queryByRole("button", { name: /^Court 1, 17:00, free/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide earlier today" }));
    expect(screen.queryByRole("button", { name: /^Court 2, 17:00 to 17:30/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Show earlier today" })).toBeInTheDocument();
  });
  it("shows a game that was ended early as over until its time has passed, and frees the later times", () => {
    const { onBooking } = draw([book("over", 1, "17:00", "17:35", { club_member_id: "me" })]); // it is 17:40
    fireEvent.click(screen.getByRole("button", { name: "Court 1, 17:00 to 17:35, game ended" }));
    expect(onBooking).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /^Court 1, 18:00, free/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Court 1, 17:30, free/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "See booking" })).toBeNull();
  });
  it("draws each part of the day as the grid in small: a numbered column per court, a row per time", () => {
    draw();
    const evening = screen.getByRole("button", { name: /^Evening/ });
    const numbers = [...evening.querySelectorAll("small")].map((court) => court.textContent), cells = [...evening.querySelectorAll("u")];
    expect(numbers).toEqual(["1", "2"]);
    const left = times.filter((time) => time >= "17:30");
    expect(cells).toHaveLength(left.length * 2);
    expect(cells[left.indexOf("18:00") * 2]).toHaveClass("own"); // Court 1
    expect(cells[left.indexOf("18:30") * 2 + 1]).toHaveClass("taken"); // Court 2
  });
  it("tells your own game and a closing from the rest", () => {
    draw();
    expect(screen.getByRole("button", { name: /^Court 1, 18:00 to 18:30, your booking with Ben Jones/ })).toHaveAttribute("data-member-day-slot", "own");
    const shut = screen.getByRole("button", { name: /^Court 2, 18:30 to 19:30, Closed: maintenance/ });
    expect(shut).toHaveAttribute("data-member-day-slot", "closed");
    expect(within(screen.getByRole("region", { name: "Day" })).getByText("You and Ben Jones")).toBeInTheDocument();
  });
  it("offers a court now, or nothing where times cannot be booked here", () => {
    const { onFree } = draw([]);
    fireEvent.click(screen.getByRole("button", { name: "Play now, Court 1" }));
    expect(onFree).toHaveBeenCalledWith(1, "17:30");
  });
  it("does not offer a time on a championship day", () => {
    draw([], { bookable: false, champsDays: ["2026-12-23"] });
    expect(screen.queryByRole("button", { name: /^Play now/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Wednesday 23 December, evening: Champs/ })).toBeInTheDocument();
  });
  it("offers no time on a day that is not open yet, but still opens your own booking", () => {
    const { onBooking } = draw(bookings, { notOpenYet: "This day opens for booking on Saturday 13 February." });
    expect(screen.getByText("This day opens for booking on Saturday 13 February.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /, free|^Play now|^Book / })).toBeNull();
    expect(screen.queryByText(/Tap a free time/)).toBeNull();
    expect(screen.queryByRole("group", { name: "Go to a part of the day" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /your booking with Ben Jones/ }));
    expect(onBooking).toHaveBeenCalledWith(expect.objectContaining({ id: "own" }));
  });
});
