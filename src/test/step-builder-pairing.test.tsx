import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const MEMBERS = [
  { id: "m1", name: "Anna" }, { id: "m2", name: "Ben" }, { id: "m3", name: "Cara" }, { id: "m4", name: "Dan" },
];
function chain(table: string): any {
  const result = table === "club_members" ? { data: MEMBERS, error: null } : { data: [], error: null };
  const p: any = new Proxy(() => {}, {
    get: (_t, prop) => prop === "then" ? (res: any, rej: any) => Promise.resolve(result).then(res, rej) : () => p,
    apply: () => p,
  });
  return p;
}
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const QC = ({ children }: any) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
vi.mock("@/hooks/use-club-beta-feature", () => ({ useClubBetaFeature: () => ({ data: false, isLoading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: null, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (t: string) => chain(t), rpc: () => chain("rpc") } }));
vi.mock("@/hooks/use-tournament-eligibility", () => ({ useOrgHierarchyLite: () => ({ data: null, isLoading: false }) }));
vi.mock("@/hooks/use-association-tenant", () => ({ useAssociationTenant: () => ({ isAssociation: false, orgId: null }) }));

import { StepByStepBuilder } from "@/components/smart-builder/StepByStepBuilder";

const SCORING = { mode: "standard", pointsPerGame: 11, bestOf: 5, winCondition: "win_by_2", timeCapMinutes: "", timeCapPlay: "", timeCapBreak: "" };
const seed = (partner: string) => localStorage.setItem("sh.stepbuilder.c1", JSON.stringify({
  kind: "once_off", name: "Pair test", scope: "club", periodStart: "2026-11-07", periodEnd: "2026-11-08", entries: "8", playType: "both", scoring: SCORING,
  categories: ["Open Doubles", "Singles"], categoryTypes: { "Open Doubles": "open", Singles: "open" }, unitEntries: { "Open Doubles": "8", Singles: "8" }, disc: { "Open Doubles": "doubles", Singles: "singles" },
  format: { kind: "knockout" }, seeding: "random", partner: { "Open Doubles": partner }, source: "select", picks: {},
}));

async function openPick() {
  render(<StepByStepBuilder clubId="c1" clubName="Riverside" />, { wrapper: QC });
  await waitFor(() => expect(screen.getAllByRole("button", { name: /pick \/ allocate players|select & pair players/i }).length).toBeGreaterThan(0));
  fireEvent.click(screen.getAllByRole("button", { name: /pick \/ allocate players|select & pair players/i })[0]);
  await screen.findByText("Anna");
}

describe("Step-by-Step: select & pair players", () => {
  beforeEach(() => localStorage.clear());

  it("lets the admin pair selected players with a Create pair action (multi-group tournament)", async () => {
    seed("admin");
    await openPick();
    for (const n of ["Anna", "Ben", "Cara"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${n}`) }));
    const box = screen.getByTestId("pairing-Open Doubles");
    expect(within(box).getByText(/Unpaired players \(3\)/)).toBeInTheDocument();
    fireEvent.click(within(box).getByRole("button", { name: /Anna/, pressed: false }));
    fireEvent.click(within(box).getByRole("button", { name: /Ben/, pressed: false }));
    fireEvent.click(within(box).getByRole("button", { name: /Create pair: Anna \+ Ben/ }));
    expect(within(box).getByText(/Pair 1:/).parentElement?.textContent).toMatch(/Anna \+ Ben/);
    // Cara is still unplaced/unpaired → odd one out.
    expect(within(box).getByText(/Unpaired players \(1\)/)).toBeInTheDocument();
    // Split and re-pair
    fireEvent.click(within(box).getByRole("button", { name: "Split" }));
    expect(within(box).getByText(/Unpaired players \(3\)/)).toBeInTheDocument();
  });

  it("does not show pairing controls when players choose their own partner", async () => {
    seed("players");
    await openPick();
    fireEvent.click(screen.getByRole("button", { name: /^Anna/ }));
    expect(screen.queryByTestId("pairing-Open Doubles")).toBeNull();
  });
});

describe("Step-by-Step: Club Champs invitations reuse the shared step", () => {
  beforeEach(() => localStorage.clear());
  it("shows Invitations and Messaging in the Club Champs flow before Stages & scheduling", async () => {
    localStorage.setItem("sh.stepbuilder.c1", JSON.stringify({
      kind: "period", name: "Champs test", scope: "club", periodStart: "2026-11-01", playType: "singles", scoring: SCORING,
      categories: ["Open"], disc: { Open: "singles" }, unitEntries: { Open: "8" }, format: { kind: "pools" }, seeding: "random", source: "self", elig: {},
    }));
    render(<StepByStepBuilder clubId="c1" clubName="Riverside" />, { wrapper: QC });
    const inv = await screen.findByRole("button", { name: /^\d*\s*Invitations/i });
    const labels = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    const iInv = labels.findIndex((t) => /Invitations/.test(t)), iMsg = labels.findIndex((t) => /Messaging/.test(t)), iSch = labels.findIndex((t) => /Stages & scheduling/.test(t));
    expect(iInv).toBeGreaterThan(-1); expect(iMsg).toBeGreaterThan(iInv); expect(iSch).toBeGreaterThan(iMsg);
    expect(inv).toBeTruthy();
  });
});

describe("Step-by-Step: Club Champs admin-selected + admin-paired keeps an entry notification", () => {
  beforeEach(() => localStorage.clear());
  it("shows Select & pair players then Entry notification (no Invitations), with usable pairing", async () => {
    localStorage.setItem("sh.stepbuilder.c1", JSON.stringify({
      kind: "period", name: "Champs pair", scope: "club", periodStart: "2026-11-01", playType: "doubles", scoring: SCORING,
      categories: ["Open Doubles"], categoryTypes: { "Open Doubles": "open" }, disc: { "Open Doubles": "doubles" }, unitEntries: { "Open Doubles": "8" }, format: { kind: "knockout" },
      seeding: "random", partner: { "Open Doubles": "admin" }, source: "select", picks: {}, elig: {},
    }));
    render(<StepByStepBuilder clubId="c1" clubName="Riverside" />, { wrapper: QC });
    const pick = await screen.findByRole("button", { name: /Select & pair players/i });
    const labels = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    expect(labels.some((t) => /Invitations/.test(t))).toBe(false);
    const iPick = labels.findIndex((t) => /Select & pair players/.test(t)), iNote = labels.findIndex((t) => /Entry notification/.test(t)), iFees = labels.findIndex((t) => /Fees & Payment/.test(t));
    expect(iNote).toBeGreaterThan(iPick); expect(iFees).toBeGreaterThan(iNote);
    fireEvent.click(pick);
    await screen.findByText("Anna");
    for (const n of ["Anna", "Ben"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${n}`) }));
    const box = screen.getByTestId("pairing-Open Doubles");
    fireEvent.click(within(box).getByRole("button", { name: /Anna/, pressed: false }));
    fireEvent.click(within(box).getByRole("button", { name: /Ben/, pressed: false }));
    fireEvent.click(within(box).getByRole("button", { name: /Create pair: Anna \+ Ben/ }));
    expect(within(box).getByText(/Pair 1:/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Entry notification/ })[0]);
    expect(await screen.findByText(/Inform selected players of their participation/)).toBeInTheDocument();
    expect(screen.getByText(/Your doubles partner: Ben/)).toBeInTheDocument();
  });
});

describe("Step-by-Step: Club Champs admin-paired with an entry fee", () => {
  beforeEach(() => localStorage.clear());
  it("only offers club-accepted methods and puts amount due + Pay now in the notification", async () => {
    localStorage.setItem("sh.stepbuilder.c1", JSON.stringify({
      kind: "period", name: "Champs fee", scope: "club", periodStart: "2026-11-01", playType: "doubles", scoring: SCORING,
      categories: ["Open Doubles"], categoryTypes: { "Open Doubles": "open" }, disc: { "Open Doubles": "doubles" }, unitEntries: { "Open Doubles": "8" }, format: { kind: "knockout" },
      seeding: "random", partner: { "Open Doubles": "admin" }, source: "select", elig: {},
      picks: { m1: "Open Doubles", m2: "Open Doubles" }, pairs: { "Open Doubles": [["m1", "m2"]] },
      fee: { has: true, amount: "200", varies: false, perUnit: {}, doublesBasis: "pair", doublesCover: true },
    }));
    render(<StepByStepBuilder clubId="c1" clubName="Riverside" />, { wrapper: QC });
    fireEvent.click(await screen.findByRole("button", { name: /Fees & Payment/ }));
    const box = await screen.findByTestId("accepted-methods");
    await within(box).findByRole("button", { name: /Cash at club/ });
    expect(within(box).getByRole("button", { name: /Online/ })).toBeDisabled();
    expect(within(box).getByRole("button", { name: /EFT/ })).toBeDisabled();
    expect(within(box).getByText(/Choose at least one payment method/)).toBeInTheDocument();
    fireEvent.click(within(box).getByRole("button", { name: /Cash at club/ }));
    expect(within(box).queryByText(/Choose at least one payment method/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Entry notification/ })[0]);
    await screen.findByText(/Inform selected players of their participation/);
    expect(screen.getAllByText(/Your doubles partner: Ben/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Status: Entered · Payment outstanding/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Amount due: R200 for your pair \(either partner can pay for both\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Pay now: tap the Pay button on this message, or open the tournament in SquashHub \(Cash at club\)/).length).toBeGreaterThan(0);
  });
});
