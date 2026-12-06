import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssociationRankingsTab } from "@/components/association-admin/AssociationRankingsTab";

const mocks = vi.hoisted(() => ({ body: vi.fn(), snapshot: vi.fn() }));
vi.mock("@/components/juniors/useJuniorBody", () => ({ useJuniorBody: mocks.body }));
vi.mock("@/components/juniors/JuniorDistrictRankings", () => ({ JuniorDistrictRankings: () => null }));
vi.mock("@/hooks/use-nsa-rankings", () => ({
  OVERALL_CATEGORY: "overall",
  useLatestRankingSnapshot: mocks.snapshot,
  useRankingCategories: () => ({ data: [] }),
  useRankingEntries: () => ({ data: [] }),
  useNsaSyncRuns: () => ({ data: [] }),
  useRecomputeRankings: () => ({ isPending: false }),
  useRunNsaScrape: () => ({ isPending: false }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.snapshot.mockReturnValue({ data: null, isLoading: false });
});
afterEach(cleanup);

describe("ranking scope routing", () => {
  it("loads the national snapshot without resolving a workspace on the platform page", () => {
    render(<AssociationRankingsTab clubId="" />);
    expect(mocks.body).not.toHaveBeenCalled();
    expect(mocks.snapshot).toHaveBeenCalledWith(null);
  });

  it.each([
    { data: undefined, isLoading: true, error: null },
    { data: undefined, isLoading: false, error: null },
    { data: undefined, isLoading: false, error: new Error("Scope unavailable") },
    { data: { found: true, org_id: "limpopo" }, isLoading: false, error: null },
  ])("never mounts the national snapshot for unresolved, failed or junior scope: %j", (state) => {
    mocks.body.mockReturnValue(state);
    render(<AssociationRankingsTab clubId="junior-workspace" />);
    expect(mocks.body).toHaveBeenCalledWith("junior-workspace");
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });

  it("loads the national snapshot for a resolved senior workspace", () => {
    mocks.body.mockReturnValue({ data: { found: false }, isLoading: false, error: null });
    render(<AssociationRankingsTab clubId="senior-workspace" />);
    expect(mocks.snapshot).toHaveBeenCalledWith(null);
  });
});