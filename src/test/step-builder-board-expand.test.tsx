import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const MEMBERS = [
  { id: "m1", name: "Anna" }, { id: "m2", name: "Ben" }, { id: "m3", name: "Cara" }, { id: "m4", name: "Dan" },
];
function chain(table: string): any {
  const data = table === "club_members" ? MEMBERS : table === "leagues" ? [{ id: "l1", name: "Men 1st" }, { id: "l2", name: "Men 2nd" }] : [];
  const result = { data, error: null };
  const p: any = new Proxy(() => {}, {
    get: (_t, prop) => prop === "then" ? (res: any, rej: any) => Promise.resolve(result).then(res, rej) : () => p,
    apply: () => p,
  });
  return p;
}
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const QC = ({ children }: any) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: null, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (t: string) => chain(t), rpc: () => chain("rpc") } }));
vi.mock("@/hooks/use-tournament-eligibility", () => ({ useOrgHierarchyLite: () => ({ data: null, isLoading: false }) }));
vi.mock("@/hooks/use-association-tenant", () => ({ useAssociationTenant: () => ({ isAssociation: false, orgId: null }) }));
vi.mock("@/hooks/use-club-beta-feature", () => ({ useClubBetaFeature: () => ({ data: false, isLoading: false }) }));

import { StepByStepBuilder } from "@/components/smart-builder/StepByStepBuilder";
import { TooltipProvider } from "@/components/ui/tooltip";

const SCORING = { mode: "standard", pointsPerGame: 11, bestOf: 5, winCondition: "win_by_2", timeCapMinutes: "", timeCapPlay: "", timeCapBreak: "" };

/** Admin-picked players across two categories: the board has something to show. */
const seed = () => localStorage.setItem("sh.stepbuilder.c1", JSON.stringify({
  kind: "once_off", name: "Expand test", scope: "club", entries: "8", playType: "singles", scoring: SCORING,
  categories: ["Mens A", "Ladies"], disc: { "Mens A": "singles", Ladies: "singles" }, categoryTypes: { "Mens A": "mens", Ladies: "ladies" },
  format: { kind: "knockout" }, seeding: "random", source: "select",
  elig: { "Mens A": { mode: "leagues", leagueIds: ["l1", "l2"], placement: "auto" }, Ladies: { mode: "everyone", leagueIds: [], placement: "choose" } },
  picks: { m1: "Mens A", m2: "Mens A", m3: "Ladies", m4: "Ladies" },
}));

async function openBoard() {
  render(<TooltipProvider><StepByStepBuilder clubId="c1" clubName="Riverside" initialStep="Pick" /></TooltipProvider>, { wrapper: QC });
  await screen.findByTestId("pick-board");
}

describe("Step-by-Step: category board full-screen expand", () => {
  beforeEach(() => localStorage.clear());

  it("zooms only the full-screen board within limits without changing picks, order or locks", async () => {
    seed();
    await openBoard();
    fireEvent.click(screen.getByRole("button", { name: /^Expand$/i }));
    const dlg = await screen.findByRole("dialog", { name: /full screen/i });
    const board = within(dlg).getByTestId("pick-board");
    const initialRows = board.innerHTML;
    const zoomOut = within(dlg).getByRole("button", { name: "Zoom out player board" });
    const zoomIn = within(dlg).getByRole("button", { name: "Zoom in player board" });
    for (let i = 0; i < 5; i++) fireEvent.click(zoomOut);
    expect(within(dlg).getByLabelText("Player board zoom level")).toHaveTextContent("75%");
    expect(zoomOut).toBeDisabled();
    expect(board.style.getPropertyValue("--player-board-zoom")).toBe("0.75");
    expect(dlg.style.getPropertyValue("zoom")).toBe("");
    expect(board.innerHTML).toBe(initialRows);
    fireEvent.change(within(dlg).getByRole("textbox", { name: "Search players" }), { target: { value: "Anna" } });
    expect(within(dlg).getByTestId("pick-row-m1")).toBeInTheDocument();
    for (let i = 0; i < 6; i++) fireEvent.click(zoomIn);
    expect(within(dlg).getByLabelText("Player board zoom level")).toHaveTextContent("125%");
    expect(zoomIn).toBeDisabled();
    fireEvent.click(within(dlg).getByRole("button", { name: "Reset player board zoom to 100%" }));
    expect(board.style.getPropertyValue("--player-board-zoom")).toBe("1");
    expect(within(board).getByText("Anna")).toHaveAttribute("tabindex", "0");
    fireEvent.click(within(dlg).getByRole("button", { name: /exit full screen/i }));
    expect(screen.getByTestId("pick-board").style.getPropertyValue("zoom")).toBe("");
  });

  it("opens the board across the whole screen and keeps every category", async () => {
    seed();
    await openBoard();
    fireEvent.click(screen.getByRole("button", { name: /^Expand$/i }));
    const dlg = await screen.findByRole("dialog", { name: /full screen/i });
    expect(within(dlg).getByTestId("pick-board")).toBeInTheDocument();
    expect(within(dlg).getAllByText(/Mens A/).length).toBeGreaterThan(0);
    expect(within(dlg).getAllByText(/Ladies/).length).toBeGreaterThan(0);
    // The inline board is replaced, not duplicated.
    expect(screen.getAllByTestId("pick-board")).toHaveLength(1);
  });

  it("shows individual lock state and keeps bulk actions separate", async () => {
    seed();
    await openBoard();
    expect(screen.getByRole("button", { name: /^Unlock all$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Lock Anna in place" }));
    expect(screen.getByTestId("pick-row-m1")).toHaveAttribute("data-locked", "true");
    expect(screen.getByRole("button", { name: "Unlock Anna" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 of 4 players locked")).toBeInTheDocument();
    expect(screen.getByTestId("pick-row-m2")).toHaveAttribute("data-locked", "false");
    fireEvent.click(screen.getByRole("button", { name: /^Lock all$/ }));
    expect(screen.getByText("4 of 4 players locked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Lock all$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Unlock Anna" }));
    expect(screen.getByTestId("pick-row-m1")).toHaveAttribute("data-locked", "false");
    expect(screen.getByTestId("pick-row-m2")).toHaveAttribute("data-locked", "true");
    expect(screen.getByText("3 of 4 players locked")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Unlock all$/ }));
    expect(screen.getByText("0 of 4 players locked")).toBeInTheDocument();
  });

  it("keeps bulk and individual locking available in full screen", async () => {
    seed();
    await openBoard();
    fireEvent.click(screen.getByRole("button", { name: /^Expand$/i }));
    const dlg = await screen.findByRole("dialog", { name: /full screen/i });
    fireEvent.click(within(dlg).getByRole("button", { name: /^Lock all$/ }));
    expect(within(dlg).getByText("4 of 4 players locked")).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: "Unlock Ben" }));
    expect(within(dlg).getByTestId("pick-row-m2")).toHaveAttribute("data-locked", "false");
    expect(within(dlg).getByTestId("pick-row-m1")).toHaveAttribute("data-locked", "true");
  });

  it("closes again with Escape and with the Exit button", async () => {
    seed();
    await openBoard();
    fireEvent.click(screen.getByRole("button", { name: /^Expand$/i }));
    await screen.findByRole("dialog", { name: /full screen/i });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /full screen/i })).toBeNull());
    expect(screen.getByTestId("pick-board")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Expand$/i }));
    const dlg = await screen.findByRole("dialog", { name: /full screen/i });
    fireEvent.click(within(dlg).getByRole("button", { name: /exit full screen/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /full screen/i })).toBeNull());
    expect(screen.getByTestId("pick-board")).toBeInTheDocument();
  });

  it("gives each row an arrow to move and a plus to add, with no Entered badge", async () => {
    seed();
    await openBoard();
    const board = screen.getByTestId("pick-board");
    // Compact icons replace the old wide "Move to…" / "+ Add to…" dropdowns.
    expect(within(board).getByLabelText(/Move Anna to/i)).toBeInTheDocument();
    expect(within(board).getByLabelText(/Add Anna to another event/i)).toBeInTheDocument();
    expect(within(board).queryByText("Entered")).toBeNull();
    // Each column names the leagues feeding it, or says the group is open to all.
    expect(within(board).getByText("Leagues: Men 1st, Men 2nd")).toBeInTheDocument();
    expect(within(board).getByText("All eligible members")).toBeInTheDocument();
    // Nobody has entered this setup, so every name shows italic (picked by the admin).
    expect(within(board).getByText("Anna").className).toMatch(/italic/);
    // ▲▼ still re-orders within a column.
    const column = within(board).getByText(/Mens A/).closest("div")!.parentElement!;
    const names = () => Array.from(column.querySelectorAll("ol > li")).map((li) => li.querySelector("span.truncate")?.textContent);
    expect(names()).toEqual(["Anna", "Ben"]);
    fireEvent.click(within(board).getByLabelText(/Move Anna down/i));
    await waitFor(() => expect(names()).toEqual(["Ben", "Anna"]));
  });
});
