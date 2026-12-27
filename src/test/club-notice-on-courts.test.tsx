import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { ClubControlNotice } from "@/components/ClubControlNotice";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";

const db = vi.hoisted(() => ({ note: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.note, error: null }) }) }) }) } }));

const note = (hours: number, stop_bookings = false) => ({ club_id: "c", message: "New floor.", expires_at: new Date(Date.UTC(2099, 0, 1, hours)).toISOString(), stop_bookings });
const open = (where: true | "courts") => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><MemberHomeNotices memberId="m"><ClubControlNotice clubId="c" notice={where} /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
const settle = () => new Promise((done) => setTimeout(done, 20));

beforeEach(() => localStorage.clear());

it("hidden on Courts stays hidden, there and on Home, until the club saves a new note", async () => {
  db.note = note(1);
  const courts = open("courts");
  fireEvent.click(await screen.findByRole("button", { name: "Hide: Club notice" }));
  courts.unmount();
  const again = open("courts");
  await settle();
  expect(screen.queryByText("Club notice")).toBeNull();
  again.unmount();
  const home = open(true);
  await settle();
  expect(screen.queryByText("Club notice")).toBeNull();
  home.unmount();
  db.note = note(2);
  open("courts");
  expect(await screen.findByText("Club notice")).toBeInTheDocument();
});

it("a stop on new bookings can be hidden on Home, but never on Courts", async () => {
  db.note = note(1, true);
  const home = open(true);
  fireEvent.click(await screen.findByRole("button", { name: "Hide: No new court bookings for now" }));
  home.unmount();
  open("courts");
  expect(await screen.findByText("No new court bookings for now")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Hide/ })).toBeNull();
});
